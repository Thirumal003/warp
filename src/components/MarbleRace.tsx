import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Zap } from 'lucide-react';
import * as THREE from 'three';
import type { Socket } from 'socket.io-client';
import {
  generateTrack,
  MARBLE_RADIUS,
  sweeperWorldPosition,
  type SweeperSpec,
} from '../shared/race/track.ts';

interface RacePlayer {
  userId: string;
  name: string;
  color: string;
}

interface RaceStanding {
  userId: string;
  name: string;
  color: string;
  progress: number;
  rank: number;
  finished: boolean;
  left: boolean;
}

interface RaceState {
  phase: 'lobby' | 'countdown' | 'racing' | 'finished';
  seed: number;
  elapsedMs: number;
  players: RacePlayer[];
  positions: string[];
  standings: RaceStanding[];
  results: Array<{ userId: string; name: string; color: string; place: number | null }>;
  countdownEndsAt: number | null;
  nudgeCooldownMs: number;
}

interface Props {
  socket: Socket;
  roomId: string;
  userId: string;
  onClose: () => void;
}

function makeNameSprite(name: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(name, 128, 32);
  ctx.fillStyle = color;
  ctx.fillText(name, 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(2.5, 0.62, 1);
  return sprite;
}

function disposeGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children.pop()!;
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        for (const m of child.material) m.dispose();
      } else {
        child.material.dispose();
      }
    }
  }
}

export function MarbleRace({ socket, roomId, userId, onClose }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const nudgeRef = useRef<() => void>(() => {});
  const followIdRef = useRef<string>(userId);
  const lastElapsedRef = useRef<{ elapsedMs: number; receivedAt: number; phase: RaceState['phase'] }>({
    elapsedMs: 0,
    receivedAt: Date.now(),
    phase: 'lobby',
  });
  const applyStateRef = useRef<((s: RaceState) => void) | null>(null);

  const [raceState, setRaceState] = useState<RaceState | null>(null);
  const [countdown, setCountdown] = useState('');
  const [followId, setFollowId] = useState<string>(userId);
  const [nudgeReady, setNudgeReady] = useState(true);
  const nudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    followIdRef.current = followId;
  }, [followId]);

  useEffect(() => {
    const onState = (state: RaceState) => {
      setRaceState(state);
      lastElapsedRef.current = {
        elapsedMs: state.elapsedMs ?? 0,
        receivedAt: Date.now(),
        phase: state.phase,
      };
    };
    socket.on('race:state', onState);
    socket.emit('race:join', { roomId });
    return () => {
      socket.off('race:state', onState);
      socket.emit('race:leave', { roomId });
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
    };
  }, [socket, roomId]);

  const triggerNudge = useCallback(() => {
    if (!nudgeReady) return;
    socket.emit('race:nudge', { roomId });
    const cooldown = raceState?.nudgeCooldownMs ?? 1200;
    setNudgeReady(false);
    if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = setTimeout(() => setNudgeReady(true), cooldown);
  }, [nudgeReady, raceState?.nudgeCooldownMs, roomId, socket]);

  useEffect(() => {
    nudgeRef.current = triggerNudge;
  }, [triggerNudge]);

  const sendSteer = useCallback(
    (dir: number) => {
      socket.emit('race:steer', { roomId, dir });
    },
    [socket, roomId]
  );

  // Countdown ticker
  useEffect(() => {
    if (raceState?.phase !== 'countdown' || !raceState.countdownEndsAt) {
      setCountdown('');
      return;
    }
    const update = () => {
      const left = Math.max(0, raceState.countdownEndsAt! - Date.now());
      setCountdown(left > 0 ? Math.ceil(left / 1000).toString() : '');
    };
    update();
    const timer = setInterval(update, 150);
    return () => clearInterval(timer);
  }, [raceState?.phase, raceState?.countdownEndsAt]);

  // Three.js scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141726);
    scene.fog = new THREE.Fog(0x141726, 55, 160);

    const camera = new THREE.PerspectiveCamera(60, mount.clientWidth / mount.clientHeight, 0.1, 350);
    camera.position.set(0, 14, 24);
    camera.lookAt(0, 0, -10);

    scene.add(new THREE.HemisphereLight(0xc7d2fe, 0x1f2937, 1.2));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(22, 48, 16);
    scene.add(dir);

    const trackGroup = new THREE.Group();
    scene.add(trackGroup);
    const marbleGroup = new THREE.Group();
    scene.add(marbleGroup);

    const marbles = new Map<string, { mesh: THREE.Mesh; label: THREE.Sprite; target: THREE.Vector3 }>();
    let sweeperMeshes: Array<{ mesh: THREE.Mesh; spec: SweeperSpec }> = [];
    let builtSeed: number | null = null;
    const cameraTarget = new THREE.Vector3(0, 5, 4);

    const buildTrack = (seed: number) => {
      disposeGroup(trackGroup);
      sweeperMeshes = [];
      const track = generateTrack(seed);
      builtSeed = seed;

      for (const p of track.pieces) {
        let geo: THREE.BufferGeometry;
        let mat: THREE.MeshStandardMaterial;

        if (p.role === 'bumper') {
          geo = new THREE.CylinderGeometry(p.hx, p.hx, p.hy * 2, 18);
          mat = new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: p.color,
            emissiveIntensity: 0.45,
            roughness: 0.3,
          });
        } else if (p.role === 'booster') {
          geo = new THREE.BoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2);
          mat = new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: 0xd97706,
            emissiveIntensity: 0.65,
            roughness: 0.25,
          });
        } else if (p.role === 'sweeper') {
          geo = new THREE.BoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2);
          mat = new THREE.MeshStandardMaterial({
            color: p.color,
            emissive: 0x0891b2,
            emissiveIntensity: 0.4,
            roughness: 0.35,
          });
        } else if (p.role === 'divider') {
          geo = new THREE.BoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2);
          mat = new THREE.MeshStandardMaterial({
            color: p.color,
            roughness: 0.5,
            metalness: 0.2,
          });
        } else {
          geo = new THREE.BoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2);
          mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.8 });
        }

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.set(p.rx, p.ry, p.rz);
        trackGroup.add(mesh);

        if (p.role === 'sweeper' && p.sweeper) {
          sweeperMeshes.push({ mesh, spec: p.sweeper });
        }
      }

      // Finish arch & pillars
      const archMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x22c55e,
        emissiveIntensity: 0.35,
      });
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(24, 0.7, 0.7), archMat);
      crossbar.position.set(track.finishX, track.finishY + 5, track.finishZ - 1.5);
      trackGroup.add(crossbar);

      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6, 0.8), archMat);
        pillar.position.set(track.finishX + side * 12, track.finishY + 2.2, track.finishZ - 1.5);
        trackGroup.add(pillar);
      }
    };

    const syncMarbles = (players: RacePlayer[]) => {
      const seen = new Set<string>();
      for (const player of players) {
        seen.add(player.userId);
        if (!marbles.has(player.userId)) {
          const geo = new THREE.SphereGeometry(MARBLE_RADIUS, 24, 24);
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(player.color),
            roughness: 0.2,
            metalness: 0.45,
          });
          const mesh = new THREE.Mesh(geo, mat);
          const label = makeNameSprite(player.name, player.color);
          label.position.y = 1.4;
          mesh.add(label);
          marbleGroup.add(mesh);
          marbles.set(player.userId, {
            mesh,
            label,
            target: mesh.position.clone(),
          });
        }
      }
      for (const [id, entry] of marbles) {
        if (!seen.has(id)) {
          marbleGroup.remove(entry.mesh);
          entry.mesh.geometry.dispose();
          (entry.mesh.material as THREE.Material).dispose();
          entry.label.material.map?.dispose();
          entry.label.material.dispose();
          marbles.delete(id);
        }
      }
    };

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Animate sweepers in lockstep with server elapsed time
      const info = lastElapsedRef.current;
      const elapsedSec =
        info.phase === 'racing' ? (info.elapsedMs + (Date.now() - info.receivedAt)) / 1000 : 0;
      for (const sw of sweeperMeshes) {
        const pos = sweeperWorldPosition(sw.spec, elapsedSec);
        sw.mesh.position.x = pos.x;
        sw.mesh.position.z = pos.z;
      }

      // Smooth marble positions toward latest server snapshot every frame
      for (const entry of marbles.values()) {
        entry.mesh.position.lerp(entry.target, 0.28);
        entry.label.position.y = 1.4;
      }

      const focusEntry = marbles.get(followIdRef.current) ?? marbles.values().next().value;
      if (focusEntry) {
        cameraTarget.lerp(focusEntry.mesh.position, 0.08);
        camera.position.lerp(
          new THREE.Vector3(cameraTarget.x * 0.85, cameraTarget.y + 8.5, cameraTarget.z + 12.5),
          0.08
        );
        camera.lookAt(cameraTarget.x, cameraTarget.y, cameraTarget.z - 5);
      }

      renderer.render(scene, camera);
    };
    animate();

    const applyState = (state: RaceState) => {
      if (builtSeed !== state.seed) buildTrack(state.seed);
      syncMarbles(state.players);

      for (let i = 0; i + 3 < state.positions.length; i += 4) {
        const id = state.positions[i];
        const entry = marbles.get(id);
        if (!entry) continue;
        const x = parseFloat(state.positions[i + 1]);
        const y = parseFloat(state.positions[i + 2]);
        const z = parseFloat(state.positions[i + 3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          // Snap immediately on huge respawn jumps instead of lerping through the map
          if (entry.mesh.position.distanceTo(new THREE.Vector3(x, y, z)) > 12) {
            entry.mesh.position.set(x, y, z);
          }
          entry.target.set(x, y, z);
        }
      }
    };
    applyStateRef.current = applyState;

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      applyStateRef.current = null;
      disposeGroup(trackGroup);
      for (const entry of marbles.values()) {
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
        entry.label.material.map?.dispose();
        entry.label.material.dispose();
      }
      marbles.clear();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [userId]);

  useEffect(() => {
    if (raceState && applyStateRef.current) applyStateRef.current(raceState);
  }, [raceState]);

  // Keyboard input
  useEffect(() => {
    const pressed = new Set<string>();
    const updateSteer = () => {
      let dir = 0;
      if (pressed.has('ArrowLeft') || pressed.has('KeyA')) dir -= 1;
      if (pressed.has('ArrowRight') || pressed.has('KeyD')) dir += 1;
      socket.emit('race:steer', { roomId, dir });
    };
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (down) nudgeRef.current();
        return;
      }
      if (
        e.code === 'ArrowLeft' ||
        e.code === 'KeyA' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        if (down) pressed.add(e.code);
        else pressed.delete(e.code);
        updateSteer();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => onKey(e, true);
    const onKeyUp = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      socket.emit('race:steer', { roomId, dir: 0 });
    };
  }, [socket, roomId]);

  const me = raceState?.players.find((p) => p.userId === userId);
  const canStart = raceState?.phase === 'lobby' && raceState.players.length > 0;
  const podium = raceState?.results.filter((r) => r.place !== null) ?? [];
  const standings = raceState?.standings ?? [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#141726]">
      <div
        ref={mountRef}
        className="relative flex-1 cursor-pointer"
        onClick={() => nudgeRef.current()}
      />

      {/* Top bar */}
      <div className="pointer-events-none absolute left-0 right-0 top-0 flex items-start justify-between p-4">
        <div className="pointer-events-auto rounded-xl bg-black/65 px-3 py-2 text-xs sm:text-sm text-zinc-200 backdrop-blur-sm">
          <span className="font-semibold text-amber-400">Marble Race</span>
          {raceState?.phase === 'racing' && (
            <span className="ml-2 text-zinc-400">
              A/D or arrows steer · Space hop/nudge
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto rounded-xl bg-black/65 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-200 hover:bg-black/85"
        >
          Leave race
        </button>
      </div>

      {/* Live standings / camera selector */}
      {standings.length > 0 && raceState?.phase === 'racing' && (
        <div className="absolute left-4 top-16 flex flex-col gap-1">
          {standings.map((s) => (
            <button
              key={s.userId}
              type="button"
              onClick={() => setFollowId(s.userId)}
              title={`Watch ${s.name}`}
              className={`flex items-center gap-2 rounded-lg bg-black/60 px-2.5 py-1 text-left text-xs backdrop-blur-sm transition hover:bg-black/80 ${
                s.userId === followId ? 'ring-1 ring-amber-400' : ''
              }`}
            >
              <span className="w-5 font-bold text-amber-400">#{s.rank}</span>
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="max-w-[110px] truncate text-zinc-100">
                {s.name}
                {s.userId === userId ? ' (you)' : ''}
              </span>
              <span className="ml-auto text-[11px] text-zinc-400">
                {s.finished ? 'FIN' : `${s.progress}%`}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Touch / mobile controls */}
      {raceState?.phase === 'racing' && (
        <div className="pointer-events-none absolute bottom-5 left-4 right-4 flex items-center justify-between md:hidden">
          <div className="pointer-events-auto flex gap-2">
            <button
              type="button"
              onPointerDown={() => sendSteer(-1)}
              onPointerUp={() => sendSteer(0)}
              onPointerLeave={() => sendSteer(0)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black/65 text-white ring-1 ring-white/15 active:bg-amber-500/40"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onPointerDown={() => sendSteer(1)}
              onPointerUp={() => sendSteer(0)}
              onPointerLeave={() => sendSteer(0)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black/65 text-white ring-1 ring-white/15 active:bg-amber-500/40"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
          <button
            type="button"
            onPointerDown={triggerNudge}
            disabled={!nudgeReady}
            className="pointer-events-auto inline-flex h-12 items-center gap-1.5 rounded-2xl bg-amber-500 px-4 text-sm font-bold text-black disabled:opacity-40"
          >
            <Zap className="h-4 w-4" />
            Hop
          </button>
        </div>
      )}

      {/* Desktop nudge cooldown badge */}
      {raceState?.phase === 'racing' && (
        <div className="pointer-events-none absolute bottom-4 right-4 hidden items-center gap-2 rounded-xl bg-black/60 px-3 py-1.5 text-xs text-zinc-300 md:flex">
          <Zap className={`h-3.5 w-3.5 ${nudgeReady ? 'text-amber-400' : 'text-zinc-500'}`} />
          {nudgeReady ? 'Hop ready (Space)' : 'Recharging…'}
        </div>
      )}

      {/* Countdown */}
      {countdown && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="text-8xl font-black text-white drop-shadow-2xl">{countdown}</span>
        </div>
      )}

      {/* Lobby */}
      {raceState?.phase === 'lobby' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Marble Race</h2>
            <p className="mt-2 text-xs text-zinc-400">
              {me
                ? 'Dodge bumpers and sweepers, hit boosters, and reach the finish arch first! Falls respawn automatically.'
                : 'You are spectating. Join to race!'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {raceState.players.map((p) => (
                <span
                  key={p.userId}
                  className="flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1 text-xs"
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                  {p.name}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => socket.emit('race:start', { roomId })}
              disabled={!canStart}
              className="mt-5 w-full rounded-xl bg-amber-500 px-4 py-2.5 font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
            >
              Start race ({raceState.players.length} racer{raceState.players.length === 1 ? '' : 's'})
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {raceState?.phase === 'finished' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Race over</h2>
            <div className="mt-4 space-y-2">
              {(podium.length > 0 ? podium : raceState.results).slice(0, 6).map((r) => (
                <div
                  key={r.userId}
                  className="flex items-center gap-2 rounded-lg bg-zinc-800/80 px-3 py-2 text-sm"
                >
                  <span className="w-10 font-bold text-amber-400">
                    {r.place === 1 ? '1st' : r.place === 2 ? '2nd' : r.place === 3 ? '3rd' : r.place ? `#${r.place}` : 'DNF'}
                  </span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                  <span className="text-zinc-100">{r.name}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => socket.emit('race:start', { roomId })}
              className="mt-5 w-full rounded-xl bg-amber-500 px-4 py-2.5 font-semibold text-black hover:bg-amber-400"
            >
              New track · Race again
            </button>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full rounded-xl border border-zinc-700 px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800"
            >
              Back to chat
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
