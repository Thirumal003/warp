import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Grid3X3, Pencil } from 'lucide-react';
import type { Socket } from 'socket.io-client';

type Difficulty = 'easy' | 'medium' | 'hard';

interface SudokuStanding {
  userId: string;
  name: string;
  color: string;
  progress: number;
  mistakes: number;
  finished: boolean;
  effectiveTimeMs: number | null;
  rank: number;
}

interface SudokuState {
  phase: 'lobby' | 'running' | 'finished';
  difficulty: Difficulty;
  puzzle: number[];
  totalToFill: number;
  startedAt: number;
  finishDeadlineAt: number | null;
  penaltySeconds: number;
  standings: SudokuStanding[];
}

interface Props {
  socket: Socket;
  roomId: string;
  userId: string;
  onClose: () => void;
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function SudokuGame({ socket, roomId, userId, onClose }: Props) {
  const [state, setState] = useState<SudokuState | null>(null);
  const [board, setBoard] = useState<number[]>(() => new Array<number>(81).fill(0));
  const [notes, setNotes] = useState<Record<number, number[]>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [errorFlash, setErrorFlash] = useState<{ idx: number; value: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onState = (s: SudokuState) => setState(s);
    const onResetBoard = (payload: { puzzle: number[] }) => {
      setBoard([...payload.puzzle]);
      setNotes({});
      setErrorFlash(null);
      const firstEmpty = payload.puzzle.findIndex((v) => v === 0);
      setSelected(firstEmpty >= 0 ? firstEmpty : 0);
    };

    socket.on('sudoku:state', onState);
    socket.on('sudoku:resetBoard', onResetBoard);
    socket.emit(
      'sudoku:join',
      { roomId },
      (res: { ok: boolean; board?: number[] }) => {
        if (res?.ok && Array.isArray(res.board) && res.board.length === 81) {
          setBoard(res.board);
        }
      }
    );

    return () => {
      socket.off('sudoku:state', onState);
      socket.off('sudoku:resetBoard', onResetBoard);
      socket.emit('sudoku:leave', { roomId });
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [socket, roomId]);

  useEffect(() => {
    if (state?.phase !== 'running') return;
    const timer = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(timer);
  }, [state?.phase]);

  const placeDigit = useCallback(
    (digit: number) => {
      if (!state || state.phase !== 'running' || selected === null) return;
      if (state.puzzle[selected] !== 0) return;
      if (board[selected] !== 0 && digit !== 0) return; // already solved & locked

      if (digit === 0) {
        setNotes((prev) => {
          if (!prev[selected]) return prev;
          const next = { ...prev };
          delete next[selected];
          return next;
        });
        return;
      }

      if (notesMode) {
        setNotes((prev) => {
          const current = new Set(prev[selected] ?? []);
          if (current.has(digit)) current.delete(digit);
          else current.add(digit);
          return { ...prev, [selected]: [...current].sort((a, b) => a - b) };
        });
        return;
      }

      socket.emit(
        'sudoku:move',
        { roomId, idx: selected, value: digit },
        (res: { ok: boolean; correct?: boolean }) => {
          if (!res?.ok) return;
          if (res.correct) {
            setBoard((prev) => {
              const next = [...prev];
              next[selected] = digit;
              return next;
            });
            setNotes((prev) => {
              if (!prev[selected]) return prev;
              const next = { ...prev };
              delete next[selected];
              return next;
            });
          } else {
            setErrorFlash({ idx: selected, value: digit });
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
            flashTimerRef.current = setTimeout(() => setErrorFlash(null), 650);
          }
        }
      );
    },
    [board, notesMode, roomId, selected, socket, state]
  );

  // Keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!state || state.phase !== 'running') return;
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        placeDigit(Number(e.key));
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        placeDigit(0);
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNotesMode((v) => !v);
        return;
      }
      if (selected === null) return;
      const r = Math.floor(selected / 9);
      const c = selected % 9;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected(((r + 8) % 9) * 9 + c);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected(((r + 1) % 9) * 9 + c);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelected(r * 9 + ((c + 8) % 9));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelected(r * 9 + ((c + 1) % 9));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placeDigit, selected, state]);

  const digitCounts = useMemo(() => {
    const counts = new Array<number>(10).fill(0);
    for (const v of board) {
      if (v >= 1 && v <= 9) counts[v] += 1;
    }
    return counts;
  }, [board]);

  const me = state?.standings.find((s) => s.userId === userId);
  const selectedVal = selected !== null ? board[selected] : 0;
  const selRow = selected !== null ? Math.floor(selected / 9) : -1;
  const selCol = selected !== null ? selected % 9 : -1;
  const selBox = selected !== null ? Math.floor(selRow / 3) * 3 + Math.floor(selCol / 3) : -1;

  const elapsedMs = state?.phase === 'running' ? Math.max(0, nowMs - state.startedAt) : 0;
  const graceLeftSec =
    state?.finishDeadlineAt && state.phase === 'running'
      ? Math.max(0, Math.ceil((state.finishDeadlineAt - nowMs) / 1000))
      : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0f1015] text-zinc-100 overflow-y-auto">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-800/80 px-4 py-3">
        <div className="flex items-center gap-2.5 text-sm">
          <Grid3X3 className="h-4 w-4 text-violet-400" />
          <span className="font-semibold text-violet-300">Sudoku Race</span>
          {state && (
            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] uppercase tracking-wide text-zinc-400">
              {state.difficulty}
            </span>
          )}
          {state?.phase === 'running' && (
            <span className="font-mono text-xs text-zinc-300">{formatTime(elapsedMs)}</span>
          )}
          {graceLeftSec !== null && (
            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Ends in {graceLeftSec}s
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
        >
          Leave game
        </button>
      </div>

      {/* Main Play Area */}
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-4 lg:flex-row lg:items-start lg:pt-8">
        {/* Live Progress Leaderboard */}
        {state && state.standings.length > 0 && state.phase !== 'lobby' && (
          <div className="w-full max-w-[360px] space-y-2 rounded-2xl border border-zinc-800 bg-[#15161d] p-3 lg:w-64">
            <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Live Progress
            </div>
            {state.standings.map((s) => (
              <div
                key={s.userId}
                className={`rounded-xl border px-3 py-2 ${
                  s.userId === userId
                    ? 'border-violet-500/40 bg-violet-500/10'
                    : 'border-zinc-800/80 bg-[#111218]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="font-bold text-violet-400">#{s.rank}</span>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="truncate font-medium text-zinc-100">
                      {s.name}
                      {s.userId === userId ? ' (you)' : ''}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-300">
                    {s.finished && s.effectiveTimeMs !== null
                      ? formatTime(s.effectiveTimeMs)
                      : `${s.progress}%`}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${s.progress}%`,
                      backgroundColor: s.finished ? '#22c55e' : s.color,
                    }}
                  />
                </div>
                {s.mistakes > 0 && (
                  <div className="mt-1 text-[10px] text-rose-400">
                    {s.mistakes} mistake{s.mistakes === 1 ? '' : 's'} (+{s.mistakes * state.penaltySeconds}s)
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Board + Number Pad */}
        {state?.phase === 'running' && (
          <div className="flex flex-col items-center gap-4">
            <div className="grid grid-cols-9 overflow-hidden rounded-xl border-2 border-zinc-600 bg-zinc-900 shadow-2xl">
              {board.map((val, idx) => {
                const r = Math.floor(idx / 9);
                const c = idx % 9;
                const box = Math.floor(r / 3) * 3 + Math.floor(c / 3);
                const isClue = state.puzzle[idx] !== 0;
                const isSelected = idx === selected;
                const isPeer = !isSelected && (r === selRow || c === selCol || box === selBox);
                const isSameDigit = selectedVal !== 0 && val === selectedVal && !isSelected;
                const isFlash = errorFlash?.idx === idx;
                const cellNotes = notes[idx] ?? [];

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelected(idx)}
                    className={`relative flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center border-zinc-800 text-base sm:text-lg transition ${
                      c % 3 === 2 && c !== 8 ? 'border-r-2 border-r-zinc-500' : 'border-r'
                    } ${r % 3 === 2 && r !== 8 ? 'border-b-2 border-b-zinc-500' : 'border-b'} ${
                      isFlash
                        ? 'bg-rose-500/45 text-rose-100'
                        : isSelected
                          ? 'bg-violet-500/40 ring-1 ring-inset ring-violet-300'
                          : isSameDigit
                            ? 'bg-violet-500/20'
                            : isPeer
                              ? 'bg-zinc-800/70'
                              : 'bg-[#13141a] hover:bg-zinc-800/45'
                    } ${
                      isClue
                        ? 'font-bold text-zinc-100'
                        : 'font-semibold text-violet-300'
                    }`}
                  >
                    {isFlash ? (
                      errorFlash.value
                    ) : val !== 0 ? (
                      val
                    ) : cellNotes.length > 0 ? (
                      <div className="grid grid-cols-3 gap-x-0.5 text-[8px] sm:text-[9px] leading-none text-zinc-400">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <span key={n} className="text-center">
                            {cellNotes.includes(n) ? n : ''}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {errorFlash && (
              <div className="text-xs font-medium text-rose-400">
                Wrong digit — +{state.penaltySeconds}s penalty
              </div>
            )}

            {me?.finished && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-300">
                You finished! Waiting for other players…
              </div>
            )}

            {/* Controls + Number pad */}
            <div className="w-full max-w-[396px] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setNotesMode((v) => !v)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                    notesMode
                      ? 'bg-violet-500 text-white'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Notes {notesMode ? 'ON' : 'OFF'} (N)
                </button>
                <button
                  type="button"
                  onClick={() => placeDigit(0)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-800 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-700"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear Notes
                </button>
              </div>
              <div className="grid grid-cols-9 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
                  const done = digitCounts[n] >= 9;
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={done || me?.finished}
                      onClick={() => placeDigit(n)}
                      className="flex flex-col items-center justify-center rounded-xl bg-zinc-800 py-2 text-sm font-bold text-zinc-100 transition hover:bg-violet-600 disabled:opacity-25"
                    >
                      <span>{n}</span>
                      <span className="text-[9px] font-normal text-zinc-400">
                        {Math.max(0, 9 - digitCounts[n])}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lobby */}
      {state?.phase === 'lobby' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Sudoku Race</h2>
            <p className="mt-1.5 text-xs text-zinc-400">
              Everyone gets the exact same puzzle. Fastest time wins (+{state.penaltySeconds}s penalty per mistake).
            </p>

            <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-900 p-1">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => socket.emit('sudoku:difficulty', { roomId, difficulty: d })}
                  className={`rounded-lg py-2 text-xs font-semibold capitalize transition ${
                    state.difficulty === d
                      ? 'bg-violet-500 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {state.standings.map((p) => (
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
              onClick={() => socket.emit('sudoku:start', { roomId })}
              className="mt-5 w-full rounded-xl bg-violet-500 px-4 py-2.5 font-semibold text-white hover:bg-violet-400"
            >
              Start race ({state.standings.length} player{state.standings.length === 1 ? '' : 's'})
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {state?.phase === 'finished' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-[#18191d] p-6 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Sudoku complete</h2>
            <div className="mt-4 space-y-2">
              {state.standings.slice(0, 6).map((r) => (
                <div
                  key={r.userId}
                  className="flex items-center gap-2 rounded-lg bg-zinc-800/80 px-3 py-2 text-sm"
                >
                  <span className="w-10 font-bold text-violet-400">#{r.rank}</span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                  <span className="flex-1 truncate text-left text-zinc-100">{r.name}</span>
                  <span className="font-mono text-xs text-zinc-300">
                    {r.finished && r.effectiveTimeMs !== null
                      ? formatTime(r.effectiveTimeMs)
                      : `${r.progress}%`}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-900 p-1">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => socket.emit('sudoku:difficulty', { roomId, difficulty: d })}
                  className={`rounded-lg py-1.5 text-xs font-semibold capitalize ${
                    state.difficulty === d
                      ? 'bg-violet-500 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => socket.emit('sudoku:start', { roomId })}
              className="mt-3 w-full rounded-xl bg-violet-500 px-4 py-2.5 font-semibold text-white hover:bg-violet-400"
            >
              New puzzle · Play again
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
