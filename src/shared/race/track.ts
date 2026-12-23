// Shared, seeded track generation for the marble race.
// Both the server (physics bodies) and the client (visual meshes) build the
// exact same track from the race seed, so clients never receive geometry.

export type TrackPieceRole =
  | 'floor'
  | 'wall'
  | 'booster'
  | 'bumper'
  | 'divider'
  | 'sweeper'
  | 'finish';

export interface SweeperSpec {
  baseX: number;
  baseZ: number;
  amp: number;
  speed: number;
  phase: number;
  heading: number;
}

export interface TrackPiece {
  kind: 'box';
  role: TrackPieceRole;
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  rx: number;
  ry: number;
  rz: number;
  color: number;
  sweeper?: SweeperSpec;
}

export interface RaceTrack {
  seed: number;
  lengthZ: number; // total distance to the finish (negative z direction)
  pieces: TrackPiece[];
  startZ: number;
  finishX: number;
  finishY: number;
  finishZ: number;
  laneHalfWidth: number;
}

export const MARBLE_RADIUS = 0.5;

// Deterministic PRNG (mulberry32) so server and clients agree on the track
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sweeperWorldPosition(
  sweeper: SweeperSpec,
  elapsedSec: number
): { x: number; z: number } {
  const offset = Math.sin(elapsedSec * sweeper.speed + sweeper.phase) * sweeper.amp;
  return {
    x: sweeper.baseX + Math.cos(sweeper.heading) * offset,
    z: sweeper.baseZ - Math.sin(sweeper.heading) * offset,
  };
}

const TRACK_COLORS = {
  start: 0x4f46e5,
  straight: 0x3f3f46,
  curve: 0x52525b,
  ramp: 0x27272a,
  booster: 0xf59e0b,
  bumper: 0xec4899,
  divider: 0x6366f1,
  sweeper: 0x06b6d4,
  finish: 0x22c55e,
  wall: 0x71717a,
};

const PIECE_COLORS = [
  TRACK_COLORS.straight,
  TRACK_COLORS.curve,
  TRACK_COLORS.ramp,
] as const;

/**
 * Generates a downhill obstacle course: start platform, ramps, banked curves,
 * booster pads, pinball bumpers, split-lane dividers, and moving sweeper bars,
 * ending on a wide finish pad. The track runs toward -Z and descends in Y.
 */
export function generateTrack(seed: number, segmentCount = 14): RaceTrack {
  const rng = makeRng(seed);
  const pieces: TrackPiece[] = [];
  const laneHalfWidth = 4.5;

  let x = 0;
  let z = 0;
  let y = 0;
  let heading = 0;

  const addBox = (
    role: TrackPieceRole,
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    ry: number,
    color: number,
    rx = 0,
    rz = 0,
    sweeper?: SweeperSpec
  ): void => {
    pieces.push({ kind: 'box', role, x: cx, y: cy, z: cz, hx, hy, hz, rx, ry, rz, color, sweeper });
  };

  // Start pad: wide flat platform with back & side walls
  addBox('floor', 0, -0.5, 4, 8, 0.5, 5, 0, TRACK_COLORS.start);
  addBox('wall', 0, 1.5, 9.2, 8, 1.5, 0.2, 0, TRACK_COLORS.wall);
  addBox('wall', -8.2, 1.0, 4, 0.2, 1.0, 5, 0, TRACK_COLORS.wall);
  addBox('wall', 8.2, 1.0, 4, 0.2, 1.0, 5, 0, TRACK_COLORS.wall);

  // Ramp out of the start pad
  const exitLen = 10;
  const exitDrop = 2.5;
  addBox(
    'floor',
    0,
    -exitDrop / 2 - 0.25,
    -exitLen / 2 - 1,
    laneHalfWidth,
    0.25,
    exitLen / 2,
    0,
    TRACK_COLORS.ramp,
    Math.atan2(exitDrop, exitLen)
  );
  y -= exitDrop;
  z -= exitLen + 1;

  for (let i = 0; i < segmentCount; i++) {
    const roll = rng();
    const isCurve = roll < 0.28;
    const isBooster = !isCurve && roll < 0.46;
    const isBumperGauntlet = !isCurve && !isBooster && roll < 0.66;
    const isSweeper = !isCurve && !isBooster && !isBumperGauntlet && roll < 0.84;

    if (isCurve) {
      // Banked curve slab with slight outer guardrail
      const segLen = 14;
      const turn = (rng() < 0.5 ? -1 : 1) * (0.35 + rng() * 0.3);
      const drop = 3 + rng() * 1.8;

      const midHeading = clamp(heading + turn / 2, -0.95, 0.95);
      const cx = x - Math.sin(midHeading) * (segLen / 2);
      const cz = z - Math.cos(midHeading) * (segLen / 2);
      const cy = y - drop / 2;
      const hw = laneHalfWidth + 2.5;

      addBox(
        'floor',
        cx,
        cy,
        cz,
        hw,
        0.25,
        segLen / 2,
        midHeading,
        TRACK_COLORS.curve,
        Math.atan2(drop, segLen),
        -turn * 0.45
      );

      // Side rails along the curve so marbles bounce around instead of slipping off immediately
      for (const side of [-1, 1]) {
        const offX = Math.cos(midHeading) * (hw + 0.15) * side;
        const offZ = -Math.sin(midHeading) * (hw + 0.15) * side;
        addBox('wall', cx + offX, cy + 0.8, cz + offZ, 0.2, 0.8, segLen / 2, midHeading, TRACK_COLORS.wall);
      }

      x -= Math.sin(midHeading) * segLen;
      y -= drop;
      z -= Math.cos(midHeading) * segLen;
      heading = clamp(heading + turn, -0.95, 0.95);
    } else if (isBooster) {
      // Split or fast booster ramp
      const segLen = 12;
      const drop = 3.2;
      const cx = x - Math.sin(heading) * (segLen / 2);
      const cz = z - Math.cos(heading) * (segLen / 2);
      const cy = y - drop / 2;
      const hw = laneHalfWidth + 0.5;
      addBox('floor', cx, cy, cz, hw, 0.25, segLen / 2, heading, TRACK_COLORS.ramp, Math.atan2(drop, segLen));

      // Place side booster strip or center booster
      const laneOffset = rng() < 0.5 ? (rng() < 0.5 ? -2.2 : 2.2) : 0;
      const bx = cx + Math.cos(heading) * laneOffset;
      const bz = cz - Math.sin(heading) * laneOffset;
      addBox('booster', bx, cy + 0.3, bz, 1.35, 0.08, segLen / 2 - 0.5, heading, TRACK_COLORS.booster);

      if (laneOffset !== 0) {
        // Center divider creating a risk/reward split lane
        addBox('divider', cx, cy + 0.85, cz, 0.45, 0.75, segLen / 2 - 1.2, heading, TRACK_COLORS.divider);
      }

      for (const side of [-1, 1]) {
        const offX = Math.cos(heading) * (hw + 0.2) * side;
        const offZ = -Math.sin(heading) * (hw + 0.2) * side;
        addBox('wall', cx + offX, cy + 0.75, cz + offZ, 0.2, 0.75, segLen / 2, heading, TRACK_COLORS.wall);
      }

      x -= Math.sin(heading) * segLen;
      y -= drop;
      z -= Math.cos(heading) * segLen;
    } else if (isBumperGauntlet) {
      // Wide downhill section dotted with pinball bumpers
      const segLen = 13;
      const drop = 2.8;
      const hw = laneHalfWidth + 1.5;
      const cx = x - Math.sin(heading) * (segLen / 2);
      const cz = z - Math.cos(heading) * (segLen / 2);
      const cy = y - drop / 2;
      addBox('floor', cx, cy, cz, hw, 0.25, segLen / 2, heading, TRACK_COLORS.straight, Math.atan2(drop, segLen));

      const bumperCount = 3;
      for (let b = 0; b < bumperCount; b++) {
        const frac = (b + 1) / (bumperCount + 1) - 0.5;
        const along = frac * segLen;
        const lateral = (b % 2 === 0 ? -1 : 1) * (1.3 + rng() * 1.4);
        const bx = cx - Math.sin(heading) * along + Math.cos(heading) * lateral;
        const bz = cz - Math.cos(heading) * along - Math.sin(heading) * lateral;
        const by = cy - (along / segLen) * drop + 0.9;
        addBox('bumper', bx, by, bz, 0.75, 0.85, 0.75, heading, TRACK_COLORS.bumper);
      }

      for (const side of [-1, 1]) {
        const offX = Math.cos(heading) * (hw + 0.2) * side;
        const offZ = -Math.sin(heading) * (hw + 0.2) * side;
        addBox('wall', cx + offX, cy + 0.75, cz + offZ, 0.2, 0.75, segLen / 2, heading, TRACK_COLORS.wall);
      }

      x -= Math.sin(heading) * segLen;
      y -= drop;
      z -= Math.cos(heading) * segLen;
    } else if (isSweeper) {
      // Moving oscillating barrier across the lane
      const segLen = 12;
      const drop = 2.6;
      const hw = laneHalfWidth + 0.8;
      const cx = x - Math.sin(heading) * (segLen / 2);
      const cz = z - Math.cos(heading) * (segLen / 2);
      const cy = y - drop / 2;
      addBox('floor', cx, cy, cz, hw, 0.25, segLen / 2, heading, TRACK_COLORS.straight, Math.atan2(drop, segLen));

      addBox('sweeper', cx, cy + 0.95, cz, 1.5, 0.8, 0.45, heading, TRACK_COLORS.sweeper, 0, 0, {
        baseX: cx,
        baseZ: cz,
        amp: hw - 1.7,
        speed: 1.8 + rng() * 1.2,
        phase: rng() * Math.PI * 2,
        heading,
      });

      for (const side of [-1, 1]) {
        const offX = Math.cos(heading) * (hw + 0.2) * side;
        const offZ = -Math.sin(heading) * (hw + 0.2) * side;
        addBox('wall', cx + offX, cy + 0.75, cz + offZ, 0.2, 0.75, segLen / 2, heading, TRACK_COLORS.wall);
      }

      x -= Math.sin(heading) * segLen;
      y -= drop;
      z -= Math.cos(heading) * segLen;
    } else {
      // Fast straight downhill with side rails
      const segLen = 10 + rng() * 4;
      const drop = 2.2 + rng() * 2;
      const halfWidth = rng() < 0.25 ? laneHalfWidth - 0.8 : laneHalfWidth;
      const cx = x - Math.sin(heading) * (segLen / 2);
      const cz = z - Math.cos(heading) * (segLen / 2);
      const cy = y - drop / 2;
      addBox(
        'floor',
        cx,
        cy,
        cz,
        halfWidth,
        0.25,
        segLen / 2,
        heading,
        PIECE_COLORS[i % PIECE_COLORS.length],
        Math.atan2(drop, segLen)
      );

      for (const side of [-1, 1]) {
        const offX = Math.cos(heading) * (halfWidth + 0.2) * side;
        const offZ = -Math.sin(heading) * (halfWidth + 0.2) * side;
        addBox('wall', cx + offX, cy + 0.75, cz + offZ, 0.2, 0.75, segLen / 2, heading, TRACK_COLORS.wall);
      }
      x -= Math.sin(heading) * segLen;
      y -= drop;
      z -= Math.cos(heading) * segLen;
    }
  }

  // Final straight into the finish pad
  const finalLen = 8;
  addBox(
    'floor',
    x - Math.sin(heading) * (finalLen / 2),
    y - 0.5,
    z - Math.cos(heading) * (finalLen / 2),
    laneHalfWidth,
    0.25,
    finalLen / 2,
    heading,
    TRACK_COLORS.ramp,
    Math.atan2(1, finalLen)
  );
  x -= Math.sin(heading) * finalLen;
  y -= 1;
  z -= Math.cos(heading) * finalLen;

  const finishX = x;
  const finishY = y;
  const finishZ = z - 6;
  addBox('finish', finishX, finishY - 0.5, (z + finishZ) / 2, 14, 0.5, 6, 0, TRACK_COLORS.finish);
  // Finish line walls funnel marbles onto the pad
  addBox('wall', finishX - 10, finishY + 1, (z + finishZ) / 2, 4, 1.5, 6, 0, TRACK_COLORS.wall);
  addBox('wall', finishX + 10, finishY + 1, (z + finishZ) / 2, 4, 1.5, 6, 0, TRACK_COLORS.wall);
  // Back wall so finished marbles stay on the pad
  addBox('wall', finishX, finishY + 1.5, finishZ - 6, 14, 1.5, 0.2, 0, TRACK_COLORS.wall);

  return {
    seed,
    lengthZ: finishZ,
    pieces,
    startZ: 4,
    finishX,
    finishY,
    finishZ,
    laneHalfWidth,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function startPositions(count: number): Array<{ x: number; y: number; z: number }> {
  const positions: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < count; i++) {
    const lane = i % 4;
    const row = Math.floor(i / 4);
    positions.push({
      x: -3 + lane * 2,
      y: 1 + MARBLE_RADIUS,
      z: 4 - row * 2,
    });
  }
  return positions;
}
