import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'warp-games-test-'));

const { GRID_W, RoomSnakeGame } = await import('./snake.ts');
const { countSolutions, generateSudokuPuzzle, MISTAKE_PENALTY_MS, RoomSudokuGame } =
  await import('./sudoku.ts');
const { generateTrack, sweeperWorldPosition } = await import('../src/shared/race/track.ts');

test('Snake solo game keeps running past the first tick and ends on wall hit', () => {
  const game = new RoomSnakeGame('general');
  game.addPlayer('u1', 'Alice', '#10b981');
  game.startImmediate();
  assert.equal(game.phase, 'running');

  game.tick(null, game.startedAt + 120);
  assert.equal(game.phase, 'running');
  assert.equal(game.snakes[0].alive, true);

  // Move right until hitting the right border
  for (let i = 0; i < GRID_W; i++) {
    game.tick(null, game.startedAt + 120 * (i + 2));
    if ((game.phase as string) === 'finished') break;
  }
  assert.equal(game.phase, 'finished');
  assert.equal(game.snakes[0].alive, false);
});

test('Snake Tron mode leaves permanent trails and spawns no fruit', () => {
  const game = new RoomSnakeGame('general');
  game.setMode('tron');
  game.addPlayer('u1', 'Alice', '#38bdf8');
  game.addPlayer('u2', 'Bob', '#f43f5e');
  game.startImmediate();

  assert.equal(game.fruits.length, 0);
  const startLen = game.snakes[0].cells.length;
  game.tick(null, game.startedAt + 1000);
  game.tick(null, game.startedAt + 2000);
  assert.ok(game.snakes[0].cells.length > startLen);
});

test('Snake ghost power-up lets a snake phase through another body', () => {
  const game = new RoomSnakeGame('general');
  game.addPlayer('u1', 'Alice', '#10b981');
  game.addPlayer('u2', 'Bob', '#f43f5e');
  game.startImmediate();

  const alice = game.snakes[0];
  const bob = game.snakes[1];
  // Position Alice heading directly into Bob's midsection while ghost is active
  alice.cells = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  alice.dir = { dx: 1, dy: 0 };
  alice.ghostUntil = game.startedAt + 5000;
  bob.cells = [{ x: 11, y: 8 }, { x: 11, y: 9 }, { x: 11, y: 10 }, { x: 11, y: 11 }];
  bob.dir = { dx: 0, dy: -1 };

  game.tick(null, game.startedAt + 1000);
  assert.equal(alice.alive, true);
  assert.equal(bob.alive, true);
});

test('Snake shrinking border activates in multiplayer sudden death and promotes waiting players', () => {
  const game = new RoomSnakeGame('general');
  game.addPlayer('u1', 'Alice', '#10b981');
  game.addPlayer('u2', 'Bob', '#f43f5e');
  game.startImmediate();

  // Late joiner goes into waitingPlayers
  game.addPlayer('u3', 'Carol', '#eab308');
  assert.equal(game.waitingPlayers.size, 1);

  assert.equal(game.borderInset, 0);
  game.tick(null, game.startedAt + 20_000);
  assert.ok(game.borderInset >= 1);

  game.reset();
  assert.equal(game.players.has('u3'), true);
  assert.equal(game.waitingPlayers.size, 0);
});

test('Snake buffered double-turn prevents accidental self-reversal', () => {
  const game = new RoomSnakeGame('general');
  game.addPlayer('u1', 'Alice', '#10b981');
  game.startImmediate();
  const s = game.snakes[0];
  s.dir = { dx: 1, dy: 0 };
  // Rapid Up then Left should both queue cleanly (not allow direct Left reverse)
  game.setDir('u1', 0, -1);
  game.setDir('u1', -1, 0);
  assert.deepEqual(s.pendingDirs, [
    { dx: 0, dy: -1 },
    { dx: -1, dy: 0 },
  ]);
  // Direct reverse with empty queue is ignored
  s.pendingDirs = [];
  game.setDir('u1', -1, 0);
  assert.deepEqual(s.pendingDirs, []);
});

test('Marble Race track includes obstacle roles and deterministic sweepers', () => {
  let sawObstacle = false;
  let sweeperPiece = null;
  for (let seed = 1; seed <= 10; seed++) {
    const track = generateTrack(seed, 16);
    const finishPad = track.pieces.find((p) => p.role === 'finish');
    assert.ok(finishPad);
    assert.equal(finishPad.x, track.finishX);
    if (track.pieces.some((p) => p.role === 'bumper' || p.role === 'sweeper' || p.role === 'divider')) {
      sawObstacle = true;
    }
    sweeperPiece = sweeperPiece ?? track.pieces.find((p) => p.role === 'sweeper' && p.sweeper) ?? null;
  }
  assert.equal(sawObstacle, true);
  if (sweeperPiece?.sweeper) {
    const p1 = sweeperWorldPosition(sweeperPiece.sweeper, 0);
    const p2 = sweeperWorldPosition(sweeperPiece.sweeper, 0.5);
    assert.notDeepEqual(p1, p2);
    assert.deepEqual(p1, sweeperWorldPosition(sweeperPiece.sweeper, 0));
  }
});

test('Sudoku generator produces valid puzzles with unique solutions', () => {
  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const { puzzle, solution } = generateSudokuPuzzle(diff);
    assert.equal(puzzle.length, 81);
    assert.equal(solution.length, 81);
    assert.equal(countSolutions(puzzle, 2), 1);
    assert.ok(puzzle.some((v) => v === 0));
    for (let i = 0; i < 81; i++) {
      if (puzzle[i] !== 0) assert.equal(puzzle[i], solution[i]);
    }
  }
});

test('Sudoku game validates moves, hides solution, applies penalty, and ranks finishers', () => {
  const game = new RoomSudokuGame('general');
  game.setDifficulty('easy');
  game.addPlayer('u1', 'Alice', '#8b5cf6');
  game.addPlayer('u2', 'Bob', '#10b981');
  assert.equal(game.start(null, 1000), true);

  const snap = game.snapshot();
  assert.equal('solution' in snap, false);

  const emptyIdx = game.puzzle.findIndex((v) => v === 0);
  const correctDigit = game.solution[emptyIdx];
  const wrongDigit = (correctDigit % 9) + 1;

  // Alice makes one mistake (+15s penalty) then solves everything
  const badMove = game.submitMove('u1', emptyIdx, wrongDigit, 2000);
  assert.equal(badMove.ok, true);
  assert.equal(badMove.correct, false);
  assert.equal(badMove.mistakes, 1);

  for (let i = 0; i < 81; i++) {
    if (game.puzzle[i] === 0) {
      game.submitMove('u1', i, game.solution[i], 11_000);
    }
  }
  const alice = game.players.get('u1')!;
  assert.equal(alice.effectiveTimeMs, 10_000 + MISTAKE_PENALTY_MS);

  // Bob finishes 5s later with zero mistakes, so Bob ranks #1!
  for (let i = 0; i < 81; i++) {
    if (game.puzzle[i] === 0) {
      game.submitMove('u2', i, game.solution[i], 16_000);
    }
  }
  const standings = game.standings();
  assert.equal(standings[0].userId, 'u2');
  assert.equal(standings[1].userId, 'u1');
});
