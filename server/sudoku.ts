import type { Server, Socket } from 'socket.io';
import { getRoomById, insertMessage } from './db.ts';

export type SudokuDifficulty = 'easy' | 'medium' | 'hard';
export type SudokuPhase = 'lobby' | 'running' | 'finished';

export const MISTAKE_PENALTY_MS = 15_000;
const GRACE_AFTER_FIRST_MS = 90_000;

const TARGET_CLUES: Record<SudokuDifficulty, number> = {
  easy: 42,
  medium: 34,
  hard: 28,
};

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function isValidPlacement(board: number[], idx: number, value: number): boolean {
  const row = Math.floor(idx / 9);
  const col = idx % 9;
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;

  for (let i = 0; i < 9; i++) {
    const rIdx = row * 9 + i;
    if (rIdx !== idx && board[rIdx] === value) return false;
    const cIdx = i * 9 + col;
    if (cIdx !== idx && board[cIdx] === value) return false;
    const bIdx = (boxRow + Math.floor(i / 3)) * 9 + (boxCol + (i % 3));
    if (bIdx !== idx && board[bIdx] === value) return false;
  }
  return true;
}

export function countSolutions(board: number[], limit = 2): number {
  const copy = [...board];
  let count = 0;

  // Choose the empty cell with fewest valid candidates (MRV heuristic) for speed
  const search = (): void => {
    if (count >= limit) return;
    let bestIdx = -1;
    let bestCandidates: number[] = [];

    for (let idx = 0; idx < 81; idx++) {
      if (copy[idx] !== 0) continue;
      const candidates: number[] = [];
      for (let v = 1; v <= 9; v++) {
        if (isValidPlacement(copy, idx, v)) candidates.push(v);
      }
      if (candidates.length === 0) return;
      if (bestIdx === -1 || candidates.length < bestCandidates.length) {
        bestIdx = idx;
        bestCandidates = candidates;
        if (candidates.length === 1) break;
      }
    }

    if (bestIdx === -1) {
      count += 1;
      return;
    }

    for (const v of bestCandidates) {
      copy[bestIdx] = v;
      search();
      copy[bestIdx] = 0;
      if (count >= limit) return;
    }
  };

  search();
  return count;
}

function generateSolvedBoard(): number[] {
  const board = new Array<number>(81).fill(0);

  // Fill 3 independent diagonal 3x3 boxes randomly first
  for (let box = 0; box < 3; box++) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    let k = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        board[(box * 3 + r) * 9 + (box * 3 + c)] = digits[k++];
      }
    }
  }

  const solve = (): boolean => {
    let idx = -1;
    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return true;
    for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
      if (isValidPlacement(board, idx, v)) {
        board[idx] = v;
        if (solve()) return true;
        board[idx] = 0;
      }
    }
    return false;
  };

  solve();
  return board;
}

export function generateSudokuPuzzle(difficulty: SudokuDifficulty): {
  puzzle: number[];
  solution: number[];
} {
  const solution = generateSolvedBoard();
  const puzzle = [...solution];
  const targetClues = TARGET_CLUES[difficulty];
  const positions = shuffle(Array.from({ length: 81 }, (_, i) => i));
  let clues = 81;

  for (const idx of positions) {
    if (clues <= targetClues) break;
    const saved = puzzle[idx];
    puzzle[idx] = 0;
    if (countSolutions(puzzle, 2) !== 1) {
      puzzle[idx] = saved;
    } else {
      clues -= 1;
    }
  }

  return { puzzle, solution };
}

export function formatSudokuTime(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface SudokuPlayer {
  userId: string;
  name: string;
  color: string;
  board: number[];
  mistakes: number;
  filledCount: number;
  finishedAt: number | null;
  effectiveTimeMs: number | null;
}

export interface SudokuStanding {
  userId: string;
  name: string;
  color: string;
  progress: number;
  mistakes: number;
  finished: boolean;
  effectiveTimeMs: number | null;
  rank: number;
}

export class RoomSudokuGame {
  roomId: string;
  phase: SudokuPhase = 'lobby';
  difficulty: SudokuDifficulty = 'medium';
  puzzle: number[] = new Array<number>(81).fill(0);
  solution: number[] = new Array<number>(81).fill(0);
  totalToFill = 0;
  startedAt = 0;
  finishDeadlineAt: number | null = null;
  players = new Map<string, SudokuPlayer>();
  endTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(roomId: string) {
    this.roomId = roomId;
  }

  setDifficulty(difficulty: SudokuDifficulty): boolean {
    if (this.phase === 'running') return false;
    if (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') return false;
    this.difficulty = difficulty;
    return true;
  }

  addPlayer(userId: string, name: string, color: string): void {
    const existing = this.players.get(userId);
    if (existing) {
      existing.name = name;
      existing.color = color;
      return;
    }
    this.players.set(userId, {
      userId,
      name,
      color,
      board: this.phase === 'running' ? [...this.puzzle] : new Array<number>(81).fill(0),
      mistakes: 0,
      filledCount: 0,
      finishedAt: null,
      effectiveTimeMs: null,
    });
  }

  removePlayer(userId: string): void {
    this.players.delete(userId);
    if (this.players.size === 0 && this.phase !== 'lobby') {
      this.reset();
    }
  }

  stopTimer(): void {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
  }

  reset(): void {
    this.stopTimer();
    this.phase = 'lobby';
    this.puzzle = new Array<number>(81).fill(0);
    this.solution = new Array<number>(81).fill(0);
    this.totalToFill = 0;
    this.startedAt = 0;
    this.finishDeadlineAt = null;
    for (const p of this.players.values()) {
      p.board = new Array<number>(81).fill(0);
      p.mistakes = 0;
      p.filledCount = 0;
      p.finishedAt = null;
      p.effectiveTimeMs = null;
    }
  }

  start(io: Server | null, now = Date.now()): boolean {
    if ((this.phase !== 'lobby' && this.phase !== 'finished') || this.players.size < 1) {
      return false;
    }
    this.stopTimer();
    const generated = generateSudokuPuzzle(this.difficulty);
    this.puzzle = generated.puzzle;
    this.solution = generated.solution;
    this.totalToFill = this.puzzle.filter((v) => v === 0).length;
    this.startedAt = now;
    this.finishDeadlineAt = null;
    this.phase = 'running';

    for (const p of this.players.values()) {
      p.board = [...this.puzzle];
      p.mistakes = 0;
      p.filledCount = 0;
      p.finishedAt = null;
      p.effectiveTimeMs = null;
    }

    if (io) {
      this.broadcast(io);
      io.to(`sudoku:${this.roomId}`).emit('sudoku:resetBoard', { puzzle: this.puzzle });
    }
    return true;
  }

  submitMove(
    userId: string,
    idx: number,
    value: number,
    now = Date.now()
  ): {
    ok: boolean;
    correct?: boolean;
    finished?: boolean;
    shouldEndRound?: boolean;
    startGraceTimer?: boolean;
    error?: string;
    mistakes?: number;
    board?: number[];
  } {
    if (this.phase !== 'running') return { ok: false, error: 'Round is not running.' };
    const player = this.players.get(userId);
    if (!player) return { ok: false, error: 'Not in this game.' };
    if (player.finishedAt !== null) return { ok: false, error: 'Already finished.' };
    if (!Number.isInteger(idx) || idx < 0 || idx >= 81) {
      return { ok: false, error: 'Invalid cell.' };
    }
    if (this.puzzle[idx] !== 0) {
      return { ok: false, error: 'Cannot change a starting clue.' };
    }
    if (player.board[idx] === this.solution[idx]) {
      // Correct cell is locked so players never accidentally overwrite solved cells
      return { ok: true, correct: true, mistakes: player.mistakes, board: player.board };
    }
    if (value === 0) {
      player.board[idx] = 0;
      return { ok: true, correct: true, mistakes: player.mistakes, board: player.board };
    }
    if (!Number.isInteger(value) || value < 1 || value > 9) {
      return { ok: false, error: 'Digit must be between 1 and 9.' };
    }

    if (value !== this.solution[idx]) {
      player.mistakes += 1;
      player.board[idx] = 0;
      return { ok: true, correct: false, mistakes: player.mistakes, board: player.board };
    }

    player.board[idx] = value;
    player.filledCount += 1;

    let finished = false;
    let startGraceTimer = false;
    let shouldEndRound = false;

    if (player.filledCount >= this.totalToFill) {
      finished = true;
      player.finishedAt = now;
      player.effectiveTimeMs =
        Math.max(0, now - this.startedAt) + player.mistakes * MISTAKE_PENALTY_MS;

      const allDone = [...this.players.values()].every((p) => p.finishedAt !== null);
      if (allDone) {
        shouldEndRound = true;
      } else if (!this.finishDeadlineAt) {
        this.finishDeadlineAt = now + GRACE_AFTER_FIRST_MS;
        startGraceTimer = true;
      }
    }

    return {
      ok: true,
      correct: true,
      finished,
      startGraceTimer,
      shouldEndRound,
      mistakes: player.mistakes,
      board: player.board,
    };
  }

  standings(): SudokuStanding[] {
    const list = [...this.players.values()].map((p) => ({
      userId: p.userId,
      name: p.name,
      color: p.color,
      progress:
        this.totalToFill > 0 ? Math.round((p.filledCount / this.totalToFill) * 100) : 0,
      mistakes: p.mistakes,
      finished: p.finishedAt !== null,
      effectiveTimeMs: p.effectiveTimeMs,
    }));

    list.sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.effectiveTimeMs ?? Infinity) - (b.effectiveTimeMs ?? Infinity);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (b.progress !== a.progress) return b.progress - a.progress;
      return a.mistakes - b.mistakes;
    });

    return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  /** Public snapshot sent to all players — intentionally omits `solution` and opponent boards. */
  snapshot() {
    return {
      phase: this.phase,
      difficulty: this.difficulty,
      puzzle: this.puzzle,
      totalToFill: this.totalToFill,
      startedAt: this.startedAt,
      finishDeadlineAt: this.finishDeadlineAt,
      penaltySeconds: MISTAKE_PENALTY_MS / 1000,
      standings: this.standings(),
    };
  }

  broadcast(io: Server): void {
    io.to(`sudoku:${this.roomId}`).emit('sudoku:state', this.snapshot());
  }

  finish(io: Server): void {
    if (this.phase === 'finished') return;
    this.stopTimer();
    this.phase = 'finished';
    this.finishDeadlineAt = null;
    this.broadcast(io);

    const room = getRoomById(this.roomId);
    if (room) {
      const podium = this.standings()
        .filter((s) => s.finished && s.effectiveTimeMs !== null)
        .slice(0, 3)
        .map(
          (s, idx) =>
            `${idx === 0 ? '1st' : idx === 1 ? '2nd' : '3rd'}: ${s.name} (${formatSudokuTime(s.effectiveTimeMs!)}${s.mistakes > 0 ? `, ${s.mistakes} err` : ''})`
        )
        .join(' · ');
      const message = insertMessage({
        roomId: this.roomId,
        authorId: 'system',
        authorName: 'WarpBot',
        authorColor: '#6366f1',
        content: podium
          ? `Sudoku (${this.difficulty}) finished! Podium: ${podium}`
          : `Sudoku (${this.difficulty}) round ended.`,
      });
      io.to(`room:${this.roomId}`).emit('message:new', message);
    }
  }
}

const games = new Map<string, RoomSudokuGame>();

function getGame(roomId: string): RoomSudokuGame {
  let game = games.get(roomId);
  if (!game) {
    game = new RoomSudokuGame(roomId);
    games.set(roomId, game);
  }
  return game;
}

export function registerSudokuHandlers(io: Server, socket: Socket): void {
  const getUserId = () => socket.data.userId as string | undefined;

  socket.on(
    'sudoku:join',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string; board?: number[] }) => void
    ) => {
      const uid = getUserId();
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
      game.addPlayer(uid, String(socket.data.userName || 'Member'), String(socket.data.userColor || '#6366f1'));
      socket.join(`sudoku:${room.id}`);
      game.broadcast(io);
      const board = game.players.get(uid)?.board ?? [];
      ack?.({ ok: true, board });
    }
  );

  socket.on('sudoku:leave', (payload: { roomId: string }) => {
    const uid = getUserId();
    if (!uid) return;
    const game = games.get(payload.roomId);
    if (!game) return;
    game.removePlayer(uid);
    socket.leave(`sudoku:${payload.roomId}`);
    game.broadcast(io);
  });

  socket.on('sudoku:difficulty', (payload: { roomId: string; difficulty: SudokuDifficulty }) => {
    const uid = getUserId();
    if (!uid) return;
    const game = games.get(payload.roomId);
    if (!game || !game.players.has(uid)) return;
    if (game.setDifficulty(payload.difficulty)) {
      game.broadcast(io);
    }
  });

  socket.on(
    'sudoku:start',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const uid = getUserId();
      const game = games.get(payload.roomId);
      if (!uid || !game || !game.players.has(uid)) {
        ack?.({ ok: false, error: 'Join the game first.' });
        return;
      }
      const ok = game.start(io);
      ack?.({ ok, error: ok ? undefined : 'Round already running.' });
    }
  );

  socket.on(
    'sudoku:move',
    (
      payload: { roomId: string; idx: number; value: number },
      ack?: (res: {
        ok: boolean;
        correct?: boolean;
        finished?: boolean;
        mistakes?: number;
        error?: string;
      }) => void
    ) => {
      const uid = getUserId();
      const game = games.get(payload.roomId);
      if (!uid || !game) {
        ack?.({ ok: false, error: 'Not in game.' });
        return;
      }
      const res = game.submitMove(uid, Number(payload.idx), Number(payload.value));
      ack?.({
        ok: res.ok,
        correct: res.correct,
        finished: res.finished,
        mistakes: res.mistakes,
        error: res.error,
      });
      if (!res.ok) return;

      if (res.startGraceTimer) {
        game.endTimer = setTimeout(() => game.finish(io), GRACE_AFTER_FIRST_MS);
      }
      if (res.shouldEndRound) {
        game.finish(io);
      } else {
        game.broadcast(io);
      }
    }
  );

  socket.on('disconnect', () => {
    const uid = getUserId();
    if (!uid) return;
    for (const [roomId, game] of games) {
      if (game.players.has(uid)) {
        game.removePlayer(uid);
        io.to(`sudoku:${roomId}`).emit('sudoku:state', game.snapshot());
      }
    }
  });
}
