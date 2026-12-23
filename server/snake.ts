import type { Server, Socket } from 'socket.io';
import { getRoomById, insertMessage } from './db.ts';

export const GRID_W = 40;
export const GRID_H = 30;
const TICK_MS = 120;
const COUNTDOWN_MS = 3000;
const FRUIT_COUNT = 4;
const START_LENGTH = 4;
const GROWTH_PER_FRUIT = 2;
const GOLDEN_GROWTH = 3;
const GOLDEN_SCORE = 3;
const GOLDEN_TTL_MS = 10_000;
const GHOST_DURATION_MS = 4000;
const GHOST_SPAWN_CHANCE = 0.08;
const GOLDEN_SPAWN_CHANCE = 0.14;
const SHRINK_START_MS = 18_000;
const SHRINK_INTERVAL_MS = 4000;
const MAX_BORDER_INSET = 10; // Leaves 20x10 inner arena at sudden death

export type SnakePhase = 'lobby' | 'countdown' | 'running' | 'finished';
export type SnakeMode = 'classic' | 'tron';
export type FruitKind = 'apple' | 'golden' | 'ghost';

interface SnakePlayer {
  userId: string;
  name: string;
  color: string;
}

interface Snake {
  userId: string;
  name: string;
  color: string;
  cells: Array<{ x: number; y: number }>;
  dir: { dx: number; dy: number };
  pendingDirs: Array<{ dx: number; dy: number }>;
  alive: boolean;
  place: number | null;
  score: number;
  targetLength: number;
  ghostUntil: number;
}

interface Fruit {
  x: number;
  y: number;
  kind: FruitKind;
  expiresAt: number | null;
}

function key(x: number, y: number): string {
  return `${x},${y}`;
}

export class RoomSnakeGame {
  phase: SnakePhase = 'lobby';
  mode: SnakeMode = 'classic';
  players = new Map<string, SnakePlayer>();
  waitingPlayers = new Map<string, SnakePlayer>();
  snakes: Snake[] = [];
  fruits: Fruit[] = [];
  borderInset = 0;
  startedAt = 0;
  countdownEndsAt: number | null = null;
  lastShrinkStep = 0;
  tickTimer: ReturnType<typeof setInterval> | null = null;
  countdownTimer: ReturnType<typeof setTimeout> | null = null;
  eliminationOrder: string[] = [];

  roomId: string;

  constructor(roomId: string) {
    this.roomId = roomId;
  }

  setMode(mode: SnakeMode): boolean {
    if (this.phase === 'running' || this.phase === 'countdown') return false;
    this.mode = mode === 'tron' ? 'tron' : 'classic';
    return true;
  }

  addPlayer(userId: string, name: string, color: string): void {
    const player = { userId, name, color };
    if (this.phase === 'running' || this.phase === 'countdown') {
      // Let late joiners spectate now and automatically join next round
      if (!this.players.has(userId)) {
        this.waitingPlayers.set(userId, player);
      }
      return;
    }
    this.waitingPlayers.delete(userId);
    this.players.set(userId, player);
  }

  removePlayer(userId: string): void {
    this.players.delete(userId);
    this.waitingPlayers.delete(userId);
    const snake = this.snakes.find((s) => s.userId === userId);
    if (snake && snake.alive) {
      snake.alive = false;
      if (!this.eliminationOrder.includes(userId)) {
        this.eliminationOrder.push(userId);
      }
    }
    if (this.players.size === 0 && this.waitingPlayers.size === 0 && this.phase !== 'lobby') {
      this.reset();
    }
  }

  private promoteWaitingPlayers(): void {
    for (const [id, p] of this.waitingPlayers) {
      this.players.set(id, p);
    }
    this.waitingPlayers.clear();
  }

  reset(): void {
    this.stopTimers();
    this.promoteWaitingPlayers();
    this.phase = 'lobby';
    this.snakes = [];
    this.fruits = [];
    this.borderInset = 0;
    this.startedAt = 0;
    this.countdownEndsAt = null;
    this.lastShrinkStep = 0;
    this.eliminationOrder = [];
  }

  stopTimers(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    this.tickTimer = null;
    this.countdownTimer = null;
  }

  freeCells(): Array<{ x: number; y: number }> {
    const occupied = new Set<string>();
    for (const s of this.snakes) for (const c of s.cells) occupied.add(key(c.x, c.y));
    for (const f of this.fruits) occupied.add(key(f.x, f.y));
    const free: Array<{ x: number; y: number }> = [];
    const minX = this.borderInset;
    const maxX = GRID_W - 1 - this.borderInset;
    const minY = this.borderInset;
    const maxY = GRID_H - 1 - this.borderInset;
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        if (!occupied.has(key(x, y))) free.push({ x, y });
      }
    }
    return free;
  }

  spawnFruit(forceKind?: FruitKind): void {
    if (this.mode === 'tron') return;
    const free = this.freeCells();
    if (free.length === 0) return;
    const cell = free[Math.floor(Math.random() * free.length)];
    let kind: FruitKind = forceKind ?? 'apple';
    if (!forceKind) {
      const hasGhost = this.fruits.some((f) => f.kind === 'ghost');
      const hasGolden = this.fruits.some((f) => f.kind === 'golden');
      const roll = Math.random();
      if (!hasGhost && roll < GHOST_SPAWN_CHANCE && this.snakes.length > 1) {
        kind = 'ghost';
      } else if (!hasGolden && roll < GHOST_SPAWN_CHANCE + GOLDEN_SPAWN_CHANCE) {
        kind = 'golden';
      }
    }
    this.fruits.push({
      x: cell.x,
      y: cell.y,
      kind,
      expiresAt: kind === 'apple' ? null : Date.now() + GOLDEN_TTL_MS,
    });
  }

  private setupRound(now = Date.now()): void {
    this.promoteWaitingPlayers();
    this.snakes = [];
    this.fruits = [];
    this.borderInset = 0;
    this.lastShrinkStep = 0;
    this.eliminationOrder = [];
    this.startedAt = now;

    // Spread snakes cleanly around the arena edges, heading inward
    const spawns = [
      { x: 6, y: 6, dx: 1, dy: 0 },
      { x: GRID_W - 7, y: GRID_H - 7, dx: -1, dy: 0 },
      { x: GRID_W - 7, y: 6, dx: -1, dy: 0 },
      { x: 6, y: GRID_H - 7, dx: 1, dy: 0 },
      { x: Math.floor(GRID_W / 2), y: 5, dx: 0, dy: 1 },
      { x: Math.floor(GRID_W / 2), y: GRID_H - 6, dx: 0, dy: -1 },
      { x: 5, y: Math.floor(GRID_H / 2), dx: 1, dy: 0 },
      { x: GRID_W - 6, y: Math.floor(GRID_H / 2), dx: -1, dy: 0 },
    ];

    let i = 0;
    for (const p of this.players.values()) {
      const c = spawns[i % spawns.length];
      const cells: Array<{ x: number; y: number }> = [];
      for (let j = 0; j < START_LENGTH; j++) {
        cells.push({ x: c.x - c.dx * j, y: c.y - c.dy * j });
      }
      this.snakes.push({
        userId: p.userId,
        name: p.name,
        color: p.color,
        cells,
        dir: { dx: c.dx, dy: c.dy },
        pendingDirs: [],
        alive: true,
        place: null,
        score: 0,
        targetLength: START_LENGTH,
        ghostUntil: 0,
      });
      i++;
    }

    if (this.mode === 'classic') {
      for (let f = 0; f < FRUIT_COUNT; f++) this.spawnFruit('apple');
    }
  }

  start(io: Server): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'finished') {
      return false;
    }
    this.promoteWaitingPlayers();
    if (this.players.size < 1) return false;

    this.stopTimers();
    this.setupRound();
    this.phase = 'countdown';
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    this.broadcast(io);

    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      if (this.phase !== 'countdown') return;
      this.phase = 'running';
      this.countdownEndsAt = null;
      this.startedAt = Date.now();
      this.tickTimer = setInterval(() => this.tick(io), TICK_MS);
      this.broadcast(io);
    }, COUNTDOWN_MS);

    return true;
  }

  /** Direct start without countdown (useful for tests). */
  startImmediate(): void {
    this.stopTimers();
    this.setupRound();
    this.phase = 'running';
    this.countdownEndsAt = null;
  }

  setDir(userId: string, dx: number, dy: number): void {
    const snake = this.snakes.find((s) => s.userId === userId);
    if (!snake || !snake.alive || (this.phase !== 'running' && this.phase !== 'countdown')) return;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return; // only 4 cardinal directions

    // Check against the last queued direction so rapid corner turns never self-reverse
    const refDir =
      snake.pendingDirs.length > 0
        ? snake.pendingDirs[snake.pendingDirs.length - 1]
        : snake.dir;
    if (dx === -refDir.dx && dy === -refDir.dy) return;
    if (dx === refDir.dx && dy === refDir.dy) return;
    if (snake.pendingDirs.length >= 2) snake.pendingDirs.shift();
    snake.pendingDirs.push({ dx, dy });
  }

  private inBounds(x: number, y: number): boolean {
    return (
      x >= this.borderInset &&
      x < GRID_W - this.borderInset &&
      y >= this.borderInset &&
      y < GRID_H - this.borderInset
    );
  }

  tick(io: Server | null, now = Date.now()): void {
    if (this.phase !== 'running') return;
    const alive = this.snakes.filter((s) => s.alive);
    if (alive.length === 0) {
      if (io) this.finish(io);
      else this.phase = 'finished';
      return;
    }

    // Expire timed power-ups
    this.fruits = this.fruits.filter((f) => f.expiresAt === null || f.expiresAt > now);

    // Sudden-death shrinking arena when 2+ players are in play
    if (this.snakes.length > 1) {
      const elapsed = now - this.startedAt;
      if (elapsed >= SHRINK_START_MS) {
        const step = Math.floor((elapsed - SHRINK_START_MS) / SHRINK_INTERVAL_MS) + 1;
        if (step > this.lastShrinkStep && this.borderInset < MAX_BORDER_INSET) {
          this.lastShrinkStep = step;
          this.borderInset = Math.min(MAX_BORDER_INSET, this.borderInset + 1);
          // Drop any fruit outside the new shrinking border
          this.fruits = this.fruits.filter((f) => this.inBounds(f.x, f.y));
        }
      }
    }

    // Advance heads
    const newHeads = new Map<string, { x: number; y: number }>();
    for (const s of alive) {
      const nextDir = s.pendingDirs.shift();
      if (nextDir) s.dir = nextDir;
      const head = s.cells[0];
      newHeads.set(s.userId, { x: head.x + s.dir.dx, y: head.y + s.dir.dy });
    }

    // Occupied body cells after this move
    const bodyCells = new Map<string, string>();
    for (const s of this.snakes) {
      // In Tron mode, dead snakes vanish; living snakes leave permanent trails
      if (!s.alive) continue;
      const nextHead = newHeads.get(s.userId);
      const willGrow =
        this.mode === 'tron' ||
        s.cells.length < s.targetLength ||
        (nextHead
          ? this.fruits.some((f) => f.x === nextHead.x && f.y === nextHead.y && f.kind !== 'ghost')
          : false);
      const cells = willGrow ? s.cells : s.cells.slice(0, -1);
      for (const c of cells) bodyCells.set(key(c.x, c.y), s.userId);
    }

    // Head-on collisions
    const targetCounts = new Map<string, number>();
    for (const s of alive) {
      const isGhost = s.ghostUntil > now;
      if (isGhost) continue;
      const h = newHeads.get(s.userId)!;
      const k = key(h.x, h.y);
      targetCounts.set(k, (targetCounts.get(k) ?? 0) + 1);
    }

    const deaths = new Set<string>();
    for (const s of alive) {
      const head = newHeads.get(s.userId)!;
      const k = key(head.x, head.y);
      const isGhost = s.ghostUntil > now;

      if (!this.inBounds(head.x, head.y)) {
        deaths.add(s.userId);
      } else if (!isGhost && bodyCells.has(k)) {
        deaths.add(s.userId);
      } else if (!isGhost && (targetCounts.get(k) ?? 0) > 1) {
        deaths.add(s.userId);
      }
    }

    // Apply moves and fruit effects
    for (const s of alive) {
      const head = newHeads.get(s.userId)!;
      if (deaths.has(s.userId)) {
        s.alive = false;
        s.place = null;
        if (!this.eliminationOrder.includes(s.userId)) {
          this.eliminationOrder.push(s.userId);
        }
        continue;
      }

      if (this.mode === 'classic') {
        const fruitIdx = this.fruits.findIndex((f) => f.x === head.x && f.y === head.y);
        if (fruitIdx >= 0) {
          const fruit = this.fruits.splice(fruitIdx, 1)[0];
          if (fruit.kind === 'apple') {
            s.score += 1;
            s.targetLength += GROWTH_PER_FRUIT;
          } else if (fruit.kind === 'golden') {
            s.score += GOLDEN_SCORE;
            s.targetLength += GOLDEN_GROWTH;
          } else if (fruit.kind === 'ghost') {
            s.score += 1;
            s.ghostUntil = now + GHOST_DURATION_MS;
          }
        }
        s.cells.unshift(head);
        while (s.cells.length > s.targetLength) s.cells.pop();
      } else {
        // Tron mode: trail grows forever, survival seconds act as score
        s.cells.unshift(head);
        s.targetLength = s.cells.length;
        s.score = Math.floor((now - this.startedAt) / 1000);
      }
    }

    if (this.mode === 'classic') {
      const appleCount = this.fruits.filter((f) => f.kind === 'apple').length;
      if (appleCount < FRUIT_COUNT) this.spawnFruit('apple');
      if (this.fruits.length < FRUIT_COUNT + 1 && Math.random() < 0.03) {
        this.spawnFruit();
      }
    }

    if (io) this.broadcast(io);

    const remaining = this.snakes.filter((s) => s.alive);
    const shouldFinish =
      this.snakes.length <= 1 ? remaining.length === 0 : remaining.length <= 1 && alive.length > 0;
    if (shouldFinish) {
      if (io) this.finish(io);
      else this.phase = 'finished';
    }
  }

  snapshot(now = Date.now()) {
    return {
      phase: this.phase,
      mode: this.mode,
      gridW: GRID_W,
      gridH: GRID_H,
      borderInset: this.borderInset,
      countdownEndsAt: this.countdownEndsAt,
      snakes: this.snakes.map((s) => ({
        userId: s.userId,
        name: s.name,
        color: s.color,
        cells: s.cells,
        dir: s.dir,
        alive: s.alive,
        score: s.score,
        ghostActive: s.ghostUntil > now,
      })),
      fruits: this.fruits.map((f) => ({
        x: f.x,
        y: f.y,
        kind: f.kind,
        expiringSoon: f.expiresAt !== null && f.expiresAt - now < 3000,
      })),
      players: [...this.players.values()],
      waitingCount: this.waitingPlayers.size,
      results: this.results(),
    };
  }

  results(): Array<{ userId: string; name: string; color: string; place: number | null; score: number }> {
    const survivors = this.snakes
      .filter((s) => s.alive)
      .sort((a, b) => b.score - a.score)
      .map((s, idx) => ({
        userId: s.userId,
        name: s.name,
        color: s.color,
        place: idx + 1,
        score: s.score,
      }));
    const eliminated = this.eliminationOrder
      .map((userId) => {
        const s = this.snakes.find((sn) => sn.userId === userId);
        return s
          ? { userId, name: s.name, color: s.color, place: null, score: s.score }
          : null;
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .reverse();
    const combined = [...survivors, ...eliminated];
    return combined.map((entry, idx) => ({
      ...entry,
      place: idx + 1,
    }));
  }

  broadcast(io: Server): void {
    io.to(`snake:${this.roomId}`).emit('snake:state', this.snapshot());
  }

  finish(io: Server): void {
    if (this.phase === 'finished') return;
    this.stopTimers();
    this.promoteWaitingPlayers();
    this.phase = 'finished';

    const results = this.results();
    io.to(`snake:${this.roomId}`).emit('snake:state', this.snapshot());

    const room = getRoomById(this.roomId);
    if (room && results.length > 0) {
      const winner = results[0];
      const metric = this.mode === 'tron' ? `${winner.score}s survived` : `${winner.score} pts`;
      const modeLabel = this.mode === 'tron' ? 'Tron Arena' : 'Snake Arena';
      const message = insertMessage({
        roomId: this.roomId,
        authorId: 'system',
        authorName: 'WarpBot',
        authorColor: '#6366f1',
        content: `${modeLabel} over. Winner: ${winner.name} (${metric})`,
      });
      io.to(`room:${this.roomId}`).emit('message:new', message);
    }
  }
}

const games = new Map<string, RoomSnakeGame>();

function getGame(roomId: string): RoomSnakeGame {
  let game = games.get(roomId);
  if (!game) {
    game = new RoomSnakeGame(roomId);
    games.set(roomId, game);
  }
  return game;
}

export function registerSnakeHandlers(io: Server, socket: Socket): void {
  const userId = () => socket.data.userId as string | undefined;

  socket.on(
    'snake:join',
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
      const game = getGame(room.id);
      game.addPlayer(uid, socket.data.userName as string, socket.data.userColor as string);
      socket.join(`snake:${room.id}`);
      game.broadcast(io);
      ack?.({ ok: true });
    }
  );

  socket.on('snake:leave', (payload: { roomId: string }) => {
    const uid = userId();
    if (!uid) return;
    const game = games.get(payload.roomId);
    if (!game) return;
    game.removePlayer(uid);
    socket.leave(`snake:${payload.roomId}`);
    game.broadcast(io);
  });

  socket.on('snake:mode', (payload: { roomId: string; mode: SnakeMode }) => {
    const uid = userId();
    if (!uid) return;
    const game = games.get(payload.roomId);
    if (!game || !game.players.has(uid)) return;
    if (game.setMode(payload.mode)) {
      game.broadcast(io);
    }
  });

  socket.on(
    'snake:start',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const uid = userId();
      const game = games.get(payload.roomId);
      if (!uid || !game || (!game.players.has(uid) && !game.waitingPlayers.has(uid))) {
        ack?.({ ok: false, error: 'Join the game first.' });
        return;
      }
      const ok = game.start(io);
      ack?.({ ok, error: ok ? undefined : 'Game already running.' });
    }
  );

  socket.on('snake:dir', (payload: { roomId: string; dx: number; dy: number }) => {
    const uid = userId();
    if (!uid) return;
    games.get(payload.roomId)?.setDir(uid, Number(payload.dx), Number(payload.dy));
  });

  socket.on('disconnect', () => {
    const uid = userId();
    if (!uid) return;
    for (const [roomId, game] of games) {
      if (game.players.has(uid) || game.waitingPlayers.has(uid)) {
        game.removePlayer(uid);
        io.to(`snake:${roomId}`).emit('snake:state', game.snapshot());
      }
    }
  });
}
