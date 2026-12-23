import type { Server, Socket } from 'socket.io';
import * as CANNON from 'cannon-es';
import {
  generateTrack,
  MARBLE_RADIUS,
  startPositions,
  sweeperWorldPosition,
  type RaceTrack,
  type SweeperSpec,
} from '../src/shared/race/track.ts';
import { getRoomById, insertMessage } from './db.ts';

interface RacePlayer {
  userId: string;
  name: string;
  color: string;
}

type Phase = 'lobby' | 'countdown' | 'racing' | 'finished';

const TICK_HZ = 30;
const BROADCAST_HZ = 15;
const COUNTDOWN_MS = 3500;
const MAX_RACE_MS = 95_000;
const END_AFTER_FIRST_MS = 12_000;
const NUDGE_COOLDOWN_MS = 1200;

interface Runner {
  body: CANNON.Body;
  userId: string;
  name: string;
  color: string;
  finished: boolean;
  finishOrder: number;
  outOfBounds: boolean;
  lastSafePos: { x: number; y: number; z: number };
  lastSafeAt: number;
  lastNudgeAt: number;
  respawns: number;
}

interface BoosterZone {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hz: number;
  dirX: number;
  dirZ: number;
}

interface BumperZone {
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface SweeperBody {
  body: CANNON.Body;
  spec: SweeperSpec;
}

export interface RaceStanding {
  userId: string;
  name: string;
  color: string;
  progress: number; // 0..100
  rank: number;
  finished: boolean;
  left: boolean;
}

class RoomRace {
  phase: Phase = 'lobby';
  players = new Map<string, RacePlayer>();
  track: RaceTrack;
  world: CANNON.World | null = null;
  runners: Runner[] = [];
  boosters: BoosterZone[] = [];
  bumpers: BumperZone[] = [];
  sweepers: SweeperBody[] = [];
  seed = 0;
  startedAt = 0;
  racingStartedAt = 0;
  firstFinishAt = 0;
  results: Array<{ userId: string; name: string; color: string; place: number | null }> = [];
  tickTimer: ReturnType<typeof setInterval> | null = null;
  broadcastTimer: ReturnType<typeof setInterval> | null = null;
  countdownTimer: ReturnType<typeof setTimeout> | null = null;
  endTimer: ReturnType<typeof setTimeout> | null = null;
  steerInputs = new Map<string, number>();

  roomId: string;

  constructor(roomId: string) {
    this.roomId = roomId;
    this.seed = Math.floor(Math.random() * 0xffffffff);
    this.track = generateTrack(this.seed);
  }

  addPlayer(userId: string, name: string, color: string): void {
    this.players.set(userId, { userId, name, color });
  }

  removePlayer(userId: string): void {
    this.players.delete(userId);
    this.steerInputs.delete(userId);
    if (this.phase === 'racing' || this.phase === 'countdown') {
      const runner = this.runners.find((r) => r.userId === userId);
      if (runner) runner.outOfBounds = runner.finished = true;
    }
    if (this.players.size === 0 && this.phase !== 'lobby') {
      this.stopTimers();
      this.phase = 'lobby';
      this.runners = [];
      this.world = null;
      this.results = [];
      this.firstFinishAt = 0;
      this.racingStartedAt = 0;
      this.seed = Math.floor(Math.random() * 0xffffffff);
      this.track = generateTrack(this.seed);
    }
  }

  buildWorld(): void {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -22, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    (world.solver as CANNON.GSSolver).iterations = 8;
    world.defaultContactMaterial.friction = 0.06;
    world.defaultContactMaterial.restitution = 0.3;

    this.boosters = [];
    this.bumpers = [];
    this.sweepers = [];

    for (const p of this.track.pieces) {
      if (p.role === 'booster') {
        this.boosters.push({
          cx: p.x,
          cy: p.y,
          cz: p.z,
          hx: p.hx,
          hz: p.hz,
          dirX: -Math.sin(p.ry),
          dirZ: -Math.cos(p.ry),
        });
        continue;
      }

      if (p.role === 'sweeper' && p.sweeper) {
        const body = new CANNON.Body({
          type: CANNON.Body.KINEMATIC,
          shape: new CANNON.Box(new CANNON.Vec3(p.hx, p.hy, p.hz)),
          position: new CANNON.Vec3(p.x, p.y, p.z),
        });
        body.quaternion.setFromEuler(p.rx, p.ry, p.rz);
        world.addBody(body);
        this.sweepers.push({ body, spec: p.sweeper });
        continue;
      }

      if (p.role === 'bumper') {
        this.bumpers.push({
          x: p.x,
          y: p.y,
          z: p.z,
          radius: Math.max(p.hx, p.hz) + MARBLE_RADIUS + 0.15,
        });
      }

      const body = new CANNON.Body({
        type: CANNON.Body.STATIC,
        shape: new CANNON.Box(new CANNON.Vec3(p.hx, p.hy, p.hz)),
        position: new CANNON.Vec3(p.x, p.y, p.z),
      });
      body.quaternion.setFromEuler(p.rx, p.ry, p.rz);
      world.addBody(body);
    }

    const spawns = startPositions(this.players.size);
    let i = 0;
    this.runners = [];
    for (const player of this.players.values()) {
      const spawn = spawns[i];
      const body = new CANNON.Body({
        mass: 1,
        shape: new CANNON.Sphere(MARBLE_RADIUS),
        position: new CANNON.Vec3(spawn.x, spawn.y, spawn.z),
        linearDamping: 0.04,
        angularDamping: 0.1,
      });
      world.addBody(body);
      this.runners.push({
        body,
        userId: player.userId,
        name: player.name,
        color: player.color,
        finished: false,
        finishOrder: 0,
        outOfBounds: false,
        lastSafePos: { x: spawn.x, y: spawn.y + 0.5, z: spawn.z },
        lastSafeAt: 0,
        lastNudgeAt: 0,
        respawns: 0,
      });
      i++;
    }
    this.world = world;
  }

  private computeStandings(): RaceStanding[] {
    const totalDist = Math.max(1, this.track.startZ - (this.track.finishZ - 1.5));
    const list = this.runners.map((r) => {
      const progress = r.finished && !r.outOfBounds
        ? 100
        : Math.max(
            0,
            Math.min(100, Math.round(((this.track.startZ - r.body.position.z) / totalDist) * 100))
          );
      return {
        userId: r.userId,
        name: r.name,
        color: r.color,
        progress,
        finished: r.finished && !r.outOfBounds,
        finishOrder: r.finishOrder,
        left: !this.players.has(r.userId),
        z: r.body.position.z,
      };
    });

    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.left !== b.left) return a.left ? 1 : -1;
      return a.z - b.z;
    });

    return list.map((item, idx) => ({
      userId: item.userId,
      name: item.name,
      color: item.color,
      progress: item.progress,
      rank: idx + 1,
      finished: item.finished,
      left: item.left,
    }));
  }

  snapshotState(): {
    phase: Phase;
    seed: number;
    elapsedMs: number;
    players: RacePlayer[];
    positions: string[];
    standings: RaceStanding[];
    results: RoomRace['results'];
    countdownEndsAt: number | null;
    nudgeCooldownMs: number;
  } {
    const positions: string[] = [];
    for (const r of this.runners) {
      positions.push(
        ...[r.userId, r.body.position.x, r.body.position.y, r.body.position.z].map(String)
      );
    }
    const elapsedMs =
      this.phase === 'racing' && this.racingStartedAt > 0
        ? Date.now() - this.racingStartedAt
        : 0;

    return {
      phase: this.phase,
      seed: this.seed,
      elapsedMs,
      players: [...this.players.values()],
      positions,
      standings: this.computeStandings(),
      results: this.results,
      countdownEndsAt: this.phase === 'countdown' ? this.startedAt + COUNTDOWN_MS : null,
      nudgeCooldownMs: NUDGE_COOLDOWN_MS,
    };
  }

  tick(io: Server): void {
    if (!this.world) return;

    const now = Date.now();
    const elapsedSec = (now - this.racingStartedAt) / 1000;

    // Move deterministic sweepers so server physics matches client rendering
    for (const sw of this.sweepers) {
      const pos = sweeperWorldPosition(sw.spec, elapsedSec);
      sw.body.position.set(pos.x, sw.body.position.y, pos.z);
    }

    const step = 1 / TICK_HZ;
    this.world.step(step);

    for (const r of this.runners) {
      if (r.finished || r.outOfBounds) continue;
      const pos = r.body.position;
      const vel = r.body.velocity;

      // Held left/right steering force perpendicular to travel direction
      const steer = this.steerInputs.get(r.userId) ?? 0;
      const horizSpeed = Math.hypot(vel.x, vel.z);
      if (steer !== 0 && horizSpeed > 0.4 && horizSpeed < 30) {
        const nx = vel.x / horizSpeed;
        const nz = vel.z / horizSpeed;
        r.body.applyForce(new CANNON.Vec3(-nz * steer * 68, 0, nx * steer * 68));
      }

      // Booster pads
      for (const b of this.boosters) {
        if (
          Math.abs(pos.x - b.cx) < b.hx &&
          Math.abs(pos.y - b.cy) < 3 &&
          Math.abs(pos.z - b.cz) < b.hz &&
          vel.length() < 34
        ) {
          r.body.applyForce(new CANNON.Vec3(b.dirX * 185, 0, b.dirZ * 185));
        }
      }

      // Pinball bumper knockback
      for (const bmp of this.bumpers) {
        const dx = pos.x - bmp.x;
        const dz = pos.z - bmp.z;
        const dy = Math.abs(pos.y - bmp.y);
        const dist = Math.hypot(dx, dz);
        if (dy < 1.5 && dist > 0.01 && dist < bmp.radius + 0.35) {
          const nx = dx / dist;
          const nz = dz / dist;
          r.body.applyImpulse(new CANNON.Vec3(nx * 4.5, 1.2, nz * 4.5));
        }
      }

      // Record periodic safe checkpoint for quick respawn
      if (now - r.lastSafeAt > 900 && Math.abs(vel.y) < 6 && pos.z < r.lastSafePos.z - 2) {
        r.lastSafePos = { x: pos.x, y: pos.y + 1.2, z: pos.z + 1 };
        r.lastSafeAt = now;
      }

      // Finish detection
      if (pos.z < this.track.finishZ - 1.5) {
        r.finished = true;
        r.finishOrder = this.runners.filter((x) => x.finished && !x.outOfBounds).length;
        if (!this.firstFinishAt) {
          this.firstFinishAt = now;
          this.endTimer = setTimeout(() => this.finish(io), END_AFTER_FIRST_MS);
        }
      } else if (pos.y < r.lastSafePos.y - 12 || Math.abs(pos.x - this.track.finishX) > 90) {
        // Respawn smoothly at last safe checkpoint instead of permanent elimination
        r.respawns += 1;
        r.body.position.set(r.lastSafePos.x, r.lastSafePos.y + 1, r.lastSafePos.z);
        r.body.velocity.set(0, 0, -4);
        r.body.angularVelocity.set(0, 0, 0);
      }
    }

    if (this.runners.length > 0 && this.runners.every((r) => r.finished || r.outOfBounds)) {
      this.finish(io);
      return;
    }

    if (now - this.racingStartedAt > MAX_RACE_MS) this.finish(io);
  }

  finish(io: Server): void {
    if (this.phase === 'finished') return;
    this.stopTimers();
    this.phase = 'finished';

    const finished = this.runners
      .filter((r) => r.finished && !r.outOfBounds)
      .sort((a, b) => a.finishOrder - b.finishOrder);
    const rest = this.runners
      .filter((r) => !r.finished || r.outOfBounds)
      .sort((a, b) => a.body.position.z - b.body.position.z);

    this.results = [...finished, ...rest].map((r, idx) => ({
      userId: r.userId,
      name: this.players.has(r.userId) ? r.name : `${r.name} (left)`,
      color: r.color,
      place: r.finished && !r.outOfBounds ? idx + 1 : null,
    }));

    io.to(`race:${this.roomId}`).emit('race:state', this.snapshotState());

    const room = getRoomById(this.roomId);
    if (room) {
      const podium = this.results
        .filter((r) => r.place && r.place <= 3)
        .map((r) => `${r.place === 1 ? '1st' : r.place === 2 ? '2nd' : '3rd'}: ${r.name}`)
        .join(' · ');
      const message = insertMessage({
        roomId: this.roomId,
        authorId: 'system',
        authorName: 'WarpBot',
        authorColor: '#6366f1',
        content: podium ? `Marble race finished! Podium: ${podium}` : 'Marble race ended.',
      });
      io.to(`room:${this.roomId}`).emit('message:new', message);
    }
  }

  start(io: Server): boolean {
    if ((this.phase !== 'lobby' && this.phase !== 'finished') || this.players.size < 1) {
      return false;
    }
    this.stopTimers();
    this.steerInputs.clear();
    this.results = [];
    this.firstFinishAt = 0;

    // Generate a fresh track when replaying
    if (this.phase === 'finished') {
      this.seed = Math.floor(Math.random() * 0xffffffff);
      this.track = generateTrack(this.seed);
    }

    this.phase = 'countdown';
    this.buildWorld();
    this.startedAt = Date.now();
    this.racingStartedAt = 0;
    io.to(`race:${this.roomId}`).emit('race:state', this.snapshotState());

    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      if (this.phase !== 'countdown') return;
      this.phase = 'racing';
      this.racingStartedAt = Date.now();
      for (const r of this.runners) {
        r.lastSafeAt = this.racingStartedAt;
        r.body.applyImpulse(new CANNON.Vec3((Math.random() - 0.5) * 2.5, 0, -9 - Math.random() * 5));
      }
      this.tickTimer = setInterval(() => this.tick(io), 1000 / TICK_HZ);
      this.broadcastTimer = setInterval(
        () => io.to(`race:${this.roomId}`).emit('race:state', this.snapshotState()),
        1000 / BROADCAST_HZ
      );
      io.to(`race:${this.roomId}`).emit('race:state', this.snapshotState());
    }, COUNTDOWN_MS);

    return true;
  }

  nudge(userId: string): boolean {
    if (this.phase !== 'racing') return false;
    const runner = this.runners.find((r) => r.userId === userId);
    if (!runner || runner.finished || runner.outOfBounds) return false;
    const now = Date.now();
    if (now - runner.lastNudgeAt < NUDGE_COOLDOWN_MS) return false;
    const v = runner.body.velocity;
    if (v.length() > 26) return false;
    runner.lastNudgeAt = now;
    // Slight forward hop so nudge feels responsive and fun
    runner.body.applyImpulse(new CANNON.Vec3((Math.random() - 0.5) * 2, 3.2, -5));
    return true;
  }

  stopTimers(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.endTimer) clearTimeout(this.endTimer);
    this.tickTimer = this.broadcastTimer = this.countdownTimer = this.endTimer = null;
  }

  dispose(): void {
    this.stopTimers();
  }
}

const races = new Map<string, RoomRace>();

function getRace(roomId: string): RoomRace {
  let race = races.get(roomId);
  if (!race) {
    race = new RoomRace(roomId);
    races.set(roomId, race);
  }
  return race;
}

export function registerRaceHandlers(io: Server, socket: Socket): void {
  const userId = () => socket.data.userId as string | undefined;

  socket.on(
    'race:join',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const uid = userId();
      if (!uid) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }
      const room = getRoomById(payload.roomId);
      if (!room) {
        ack?.({ ok: false, error: 'Room not found.' });
        return;
      }

      const race = getRace(room.id);
      if (!race.players.has(uid)) {
        race.addPlayer(uid, socket.data.userName as string, socket.data.userColor as string);
      }
      socket.join(`race:${room.id}`);
      io.to(`race:${room.id}`).emit('race:state', race.snapshotState());
      ack?.({ ok: true });
    }
  );

  socket.on('race:leave', (payload: { roomId: string }) => {
    const uid = userId();
    if (!uid) return;
    const race = races.get(payload.roomId);
    if (!race) return;
    race.removePlayer(uid);
    socket.leave(`race:${payload.roomId}`);
    io.to(`race:${payload.roomId}`).emit('race:state', race.snapshotState());
  });

  socket.on(
    'race:start',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const uid = userId();
      const race = races.get(payload.roomId);
      if (!uid || !race || !race.players.has(uid)) {
        ack?.({ ok: false, error: 'Join the race first.' });
        return;
      }
      const ok = race.start(io);
      ack?.({ ok, error: ok ? undefined : 'Race already running.' });
    }
  );

  socket.on('race:nudge', (payload: { roomId: string }) => {
    const uid = userId();
    if (!uid) return;
    races.get(payload.roomId)?.nudge(uid);
  });

  socket.on('race:steer', (payload: { roomId: string; dir: number }) => {
    const uid = userId();
    if (!uid) return;
    const race = races.get(payload.roomId);
    if (!race) return;
    const dir = Math.max(-1, Math.min(1, Number(payload.dir) || 0));
    if (dir === 0) race.steerInputs.delete(uid);
    else race.steerInputs.set(uid, dir);
  });

  socket.on('disconnect', () => {
    const uid = userId();
    if (!uid) return;
    for (const [roomId, race] of races) {
      if (race.players.has(uid)) {
        race.removePlayer(uid);
        io.to(`race:${roomId}`).emit('race:state', race.snapshotState());
      }
    }
  });
}

export function cleanupRace(roomId: string): void {
  races.get(roomId)?.dispose();
  races.delete(roomId);
}
