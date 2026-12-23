import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Ghost, Sparkles, Zap } from 'lucide-react';
import type { Socket } from 'socket.io-client';

interface SnakeCell {
  x: number;
  y: number;
}

interface SnakeFruit {
  x: number;
  y: number;
  kind: 'apple' | 'golden' | 'ghost';
  expiringSoon?: boolean;
}

interface SnakeState {
  phase: 'lobby' | 'countdown' | 'running' | 'finished';
  mode: 'classic' | 'tron';
  gridW: number;
  gridH: number;
  borderInset: number;
  countdownEndsAt: number | null;
  snakes: Array<{
    userId: string;
    name: string;
    color: string;
    cells: SnakeCell[];
    dir: { dx: number; dy: number };
    alive: boolean;
    score: number;
    ghostActive?: boolean;
  }>;
  fruits: SnakeFruit[];
  players: Array<{ userId: string; name: string; color: string }>;
  waitingCount: number;
  results: Array<{ userId: string; name: string; color: string; place: number | null; score: number }>;
}

interface Props {
  socket: Socket;
  roomId: string;
  userId: string;
  onClose: () => void;
}

const CELL = 18;

function drawGame(canvas: HTMLCanvasElement, state: SnakeState): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = state.gridW * CELL;
  const h = state.gridH * CELL;

  // Checkerboard arena background
  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < state.gridW; x++) {
    for (let y = 0; y < state.gridH; y++) {
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = state.mode === 'tron' ? 'rgba(56,189,248,0.03)' : 'rgba(255,255,255,0.02)';
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
  }

  // Sudden-death shrinking hazard zone
  if (state.borderInset > 0) {
    const b = state.borderInset * CELL;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.fillRect(0, 0, w, b);
    ctx.fillRect(0, h - b, w, b);
    ctx.fillRect(0, b, b, h - b * 2);
    ctx.fillRect(w - b, b, b, h - b * 2);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(b, b, w - b * 2, h - b * 2);
  }

  // Fruit & power-ups
  const blinkOff = Math.floor(Date.now() / 160) % 2 === 0;
  for (const f of state.fruits) {
    if (f.expiringSoon && blinkOff) continue;
    const cx = f.x * CELL + CELL / 2;
    const cy = f.y * CELL + CELL / 2;
    if (f.kind === 'golden') {
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (f.kind === 'ghost') {
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#0ea5e9';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(f.x * CELL + 3, f.y * CELL + 3, CELL - 6, CELL - 6, 6);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, CELL * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Snakes
  for (const snake of state.snakes) {
    const isGhost = Boolean(snake.ghostActive);
    ctx.globalAlpha = !snake.alive ? 0.2 : isGhost ? 0.55 : 1;
    ctx.fillStyle = snake.color;
    if (state.mode === 'tron' && snake.alive) {
      ctx.shadowColor = snake.color;
      ctx.shadowBlur = 6;
    }
    snake.cells.forEach((c, i) => {
      const pad = state.mode === 'tron' ? (i === 0 ? 1 : 3) : i === 0 ? 1 : 2.5;
      ctx.beginPath();
      ctx.roundRect(c.x * CELL + pad, c.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 4);
      ctx.fill();
    });
    ctx.shadowBlur = 0;

    // Head eyes & label
    const head = snake.cells[0];
    if (head) {
      if (snake.alive) {
        const hx = head.x * CELL + CELL / 2;
        const hy = head.y * CELL + CELL / 2;
        const dx = snake.dir?.dx ?? 1;
        const dy = snake.dir?.dy ?? 0;
        const px = -dy * 3.5;
        const py = dx * 3.5;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hx + dx * 3 + px, hy + dy * 3 + py, 2.2, 0, Math.PI * 2);
        ctx.arc(hx + dx * 3 - px, hy + dy * 3 - py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = snake.alive ? 1 : 0.4;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(snake.name, head.x * CELL + CELL / 2, head.y * CELL - 4);
      ctx.fillStyle = isGhost ? '#7dd3fc' : '#ffffff';
      ctx.fillText(snake.name, head.x * CELL + CELL / 2, head.y * CELL - 4);
    }
    ctx.globalAlpha = 1;
  }
}

export function SnakeGame({ socket, roomId, userId, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [state, setState] = useState<SnakeState | null>(null);
  const [countdown, setCountdown] = useState('');

  const sendDir = useCallback(
    (dx: number, dy: number) => {
      socket.emit('snake:dir', { roomId, dx, dy });
    },
    [socket, roomId]
  );

  useEffect(() => {
    const onState = (s: SnakeState) => {
      setState(s);
      const canvas = canvasRef.current;
      if (canvas) drawGame(canvas, s);
    };
    socket.on('snake:state', onState);
    socket.emit('snake:join', { roomId });
    return () => {
      socket.off('snake:state', onState);
      socket.emit('snake:leave', { roomId });
    };
  }, [socket, roomId]);

  useEffect(() => {
    if (state?.phase !== 'countdown' || !state.countdownEndsAt) {
      setCountdown('');
      return;
    }
    const tick = () => {
      const left = Math.max(0, state.countdownEndsAt! - Date.now());
      setCountdown(left > 0 ? Math.ceil(left / 1000).toString() : '');
    };
    tick();
    const timer = setInterval(tick, 150);
    return () => clearInterval(timer);
  }, [state?.phase, state?.countdownEndsAt]);

  useEffect(() => {
    const dirFromCode = (code: string): { dx: number; dy: number } | null => {
      switch (code) {
        case 'ArrowUp':
        case 'KeyW':
          return { dx: 0, dy: -1 };
        case 'ArrowDown':
        case 'KeyS':
          return { dx: 0, dy: 1 };
        case 'ArrowLeft':
        case 'KeyA':
          return { dx: -1, dy: 0 };
        case 'ArrowRight':
        case 'KeyD':
          return { dx: 1, dy: 0 };
        default:
          return null;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const dir = dirFromCode(e.code);
      if (dir) {
        e.preventDefault();
        sendDir(dir.dx, dir.dy);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sendDir]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.hypot(dx, dy) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) sendDir(dx > 0 ? 1 : -1, 0);
    else sendDir(0, dy > 0 ? 1 : -1);
  };

  const me = state?.snakes.find((s) => s.userId === userId);
  const inRound = Boolean(me);
  const myAlive = me?.alive ?? true;
  const results = state?.results ?? [];
  const isTron = state?.mode === 'tron';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0e1015] p-3 sm:p-4 touch-none"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Bar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl bg-black/65 px-3 py-2 text-xs sm:text-sm text-zinc-200 backdrop-blur-sm">
          <span className={`font-semibold ${isTron ? 'text-sky-400' : 'text-emerald-400'}`}>
            {isTron ? 'Tron Arena' : 'Snake Arena'}
          </span>
          {(state?.phase === 'running' || state?.phase === 'countdown') && (
            <span className="text-zinc-400">Arrows / WASD / Swipe</span>
          )}
          {state && state.borderInset > 0 && state.phase === 'running' && (
            <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[11px] font-semibold text-rose-300">
              Zone shrinking!
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto rounded-xl bg-black/65 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-200 hover:bg-black/85"
        >
          Leave game
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={state ? state.gridW * CELL : 720}
        height={state ? state.gridH * CELL : 540}
        className="max-h-[68vh] max-w-full rounded-xl border border-zinc-800 shadow-2xl"
      />

      {/* Scoreboard */}
      {state && state.snakes.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {state.snakes.map((s) => (
            <div
              key={s.userId}
              className={`flex items-center gap-1.5 rounded-lg bg-black/55 px-2.5 py-1 text-xs ${
                s.userId === userId ? (isTron ? 'ring-1 ring-sky-400' : 'ring-1 ring-emerald-400') : ''
              } ${s.alive ? '' : 'opacity-40 line-through'}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="text-zinc-200">{s.name}</span>
              {s.ghostActive && <Ghost className="h-3 w-3 text-sky-300" />}
              <span className="text-zinc-400">{isTron ? `${s.score}s` : s.score}</span>
            </div>
          ))}
        </div>
      )}

      {/* Touch D-pad for mobile/tablets */}
      {state?.phase === 'running' && myAlive && inRound && (
        <div className="mt-3 grid grid-cols-3 gap-1.5 md:hidden">
          <div />
          <button
            type="button"
            onPointerDown={() => sendDir(0, -1)}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/85 text-zinc-100 active:bg-zinc-700"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
          <div />
          <button
            type="button"
            onPointerDown={() => sendDir(-1, 0)}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/85 text-zinc-100 active:bg-zinc-700"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={() => sendDir(0, 1)}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/85 text-zinc-100 active:bg-zinc-700"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={() => sendDir(1, 0)}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/85 text-zinc-100 active:bg-zinc-700"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Countdown */}
      {countdown && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="text-8xl font-black text-white drop-shadow-2xl">{countdown}</span>
        </div>
      )}

      {/* Lobby */}
      {state?.phase === 'lobby' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Snake Arena</h2>
            <p className="mt-1.5 text-xs text-zinc-400">
              {isTron
                ? 'Trails never disappear. Box everyone else in to survive!'
                : 'Eat apples (+1), golden orbs (+3), and ghost pills to phase through snakes.'}
            </p>

            {/* Mode selector */}
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => socket.emit('snake:mode', { roomId, mode: 'classic' })}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  !isTron ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Classic
              </button>
              <button
                type="button"
                onClick={() => socket.emit('snake:mode', { roomId, mode: 'tron' })}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  isTron ? 'bg-sky-400 text-black' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Tron
              </button>
            </div>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {state.players.map((p) => (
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
              onClick={() => socket.emit('snake:start', { roomId })}
              className={`mt-5 w-full rounded-xl px-4 py-2.5 font-semibold text-black transition ${
                isTron ? 'bg-sky-400 hover:bg-sky-300' : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              Start {isTron ? 'Tron' : 'Classic'} ({state.players.length} player
              {state.players.length === 1 ? '' : 's'})
            </button>
          </div>
        </div>
      )}

      {/* Spectator / Eliminated banner */}
      {state?.phase === 'running' && (!inRound || !myAlive) && (
        <div className="pointer-events-none absolute top-16 rounded-lg bg-black/75 px-4 py-2 text-xs font-medium text-amber-300">
          {!inRound ? 'Spectating — you will join next round' : 'You were eliminated — spectating'}
        </div>
      )}

      {/* Results */}
      {state?.phase === 'finished' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">
              {isTron ? 'Tron round over' : 'Game over'}
            </h2>
            <div className="mt-4 space-y-2">
              {results.slice(0, 6).map((r) => (
                <div
                  key={r.userId}
                  className="flex items-center gap-2 rounded-lg bg-zinc-800/80 px-3 py-2 text-sm"
                >
                  <span className="w-12 font-bold text-emerald-400">
                    {r.place === 1 ? '1st' : `#${r.place}`}
                  </span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                  <span className="flex-1 text-left text-zinc-100">{r.name}</span>
                  <span className="text-zinc-400">{isTron ? `${r.score}s` : `${r.score} pts`}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => socket.emit('snake:mode', { roomId, mode: 'classic' })}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  !isTron ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Classic
              </button>
              <button
                type="button"
                onClick={() => socket.emit('snake:mode', { roomId, mode: 'tron' })}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  isTron ? 'bg-sky-400 text-black' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Tron
              </button>
            </div>
            <button
              type="button"
              onClick={() => socket.emit('snake:start', { roomId })}
              className={`mt-3 w-full rounded-xl px-4 py-2.5 font-semibold text-black ${
                isTron ? 'bg-sky-400 hover:bg-sky-300' : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              Play again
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
