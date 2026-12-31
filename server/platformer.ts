import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { rooms, broadcastInRoom, getRoomMembers } from './index.js';
import { db } from './db.js';
import type { Game } from './types.js';

// --- Types ---
interface Point {
  x: number
  y: number
}

interface Size {
  width: number
  height: number
}

interface Velocity {
  vx: number
  vy: number
}

// Power-up types
interface PowerUp {
  id: string
  type: 'speed' | 'jump' | 'invincibility' | 'coinMultiplier' | 'extraLife'
  position: Point
  size: number
  collected: boolean
  collectedBy?: string
  duration: number // Duration in milliseconds
  value?: number // For power-ups with numeric values (e.g., multiplier)
}

// Active power-up effect on a player
interface ActivePowerUp {
  type: 'speed' | 'jump' | 'invincibility' | 'coinMultiplier'
  endTime: number
  value?: number
}

interface PlayerState {
  id: string
  name: string
  color: string
  position: Point
  velocity: Velocity
  size: Size
  onGround: boolean
  jumping: boolean
  facingRight: boolean
  coins: number
  lives: number
  dead: boolean
  finished: boolean
  finishTime: number | null
  score: number
  activePowerUps: ActivePowerUp[]
  invincible: boolean
  powerUpIndicator: string | null
  checkpoints: string[] // Checkpoint IDs reached
  lastCheckpoint: string | null
  respawnPosition: Point | null
}

interface Platform {
  id: string
  position: Point
  size: Size
  type: 'solid' | 'bounce' | 'moving' | 'disappearing' | 'checkpoint'
  speed?: number // For moving platforms
  direction?: number // For moving platforms: 1 = right/down, -1 = left/up
  range?: number // For moving platforms
  startPosition: Point // For moving platforms
  checkpointId?: string // For checkpoint platforms
}

interface Coin {
  id: string
  position: Point
  size: number
  collected: boolean
  collectedBy?: string
  value?: number // Coin value (default 10)
}

interface Enemy {
  id: string
  type: 'static' | 'patrol' | 'jump' | 'chase'
  position: Point
  size: Size
  direction: number
  speed: number
  range?: Point // For patrol enemies
  startPosition: Point
  chaseRange?: number // For chase enemies
  chaseTarget?: string // Player ID being chased
  jumpCooldown?: number
  jumpForce?: number
}

interface Level {
  id: string
  name: string
  width: number
  height: number
  startPosition: Point
  exitPosition: Point
  platforms: Platform[]
  coins: Coin[]
  enemies: Enemy[]
  powerUps: PowerUp[]
  backgroundColor: string
  gravity: number
  maxVelocity: Point
  jumpStrength: number
  moveSpeed: number
  timeLimit?: number // For time trial mode (in milliseconds)
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | 'master'
}

interface GameState {
  id: string
  roomId: string
  level: Level
  players: Map<string, PlayerState>
  startedAt: number | null
  finished: boolean
  winnerId: string | null
  loop: ReturnType<typeof setInterval> | null
  gameMode: GameMode
  timeRemaining: number // For time trial mode
}

// Game modes
type GameMode = 'standard' | 'timeTrial' | 'survival' | 'deathmatch' | 'coinRush'

// --- Constants ---
const PLAYER_SIZE = { width: 24, height: 40 }
const DEFAULT_GRAVITY = 0.8
const DEFAULT_MAX_VELOCITY = { x: 8, y: 15 }
const DEFAULT_JUMP_STRENGTH = -12
const DEFAULT_MOVE_SPEED = 6
const TICK_RATE = 16 // ~60fps
const COLLECT_RADIUS = 20
const POWERUP_RADIUS = 20

// Power-up durations (ms)
const POWERUP_DURATIONS = {
  speed: 10000, // 10 seconds
  jump: 10000, // 10 seconds
  invincibility: 8000, // 8 seconds
  coinMultiplier: 15000, // 15 seconds
}

// Power-up values
const POWERUP_VALUES = {
  speed: 1.5, // 1.5x speed
  jump: 1.4, // 1.4x jump
  coinMultiplier: 2, // 2x coins
}

// --- Default Levels ---
const DEFAULT_LEVELS: Level[] = [
  {
    id: 'level1',
    name: 'Tutorial',
    width: 800,
    height: 400,
    startPosition: { x: 50, y: 300 },
    exitPosition: { x: 750, y: 50 },
    platforms: [
      { id: 'ground', position: { x: 0, y: 380 }, size: { width: 800, height: 20 }, type: 'solid', startPosition: { x: 0, y: 380 } },
      { id: 'platform1', position: { x: 100, y: 300 }, size: { width: 100, height: 20 }, type: 'solid', startPosition: { x: 100, y: 300 } },
      { id: 'platform2', position: { x: 250, y: 250 }, size: { width: 100, height: 20 }, type: 'solid', startPosition: { x: 250, y: 250 } },
      { id: 'platform3', position: { x: 400, y: 200 }, size: { width: 100, height: 20 }, type: 'solid', startPosition: { x: 400, y: 200 } },
      { id: 'platform4', position: { x: 550, y: 150 }, size: { width: 100, height: 20 }, type: 'solid', startPosition: { x: 550, y: 150 } },
      { id: 'bounce', position: { x: 300, y: 350 }, size: { width: 80, height: 20 }, type: 'bounce', startPosition: { x: 300, y: 350 } },
      { id: 'moving1', position: { x: 200, y: 200 }, size: { width: 80, height: 20 }, type: 'moving', speed: 2, direction: 1, range: 150, startPosition: { x: 200, y: 200 } },
      { id: 'checkpoint1', position: { x: 350, y: 300 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 350, y: 300 }, checkpointId: 'cp1' },
    ],
    coins: [
      { id: 'coin1', position: { x: 150, y: 270 }, size: 12, collected: false, value: 10 },
      { id: 'coin2', position: { x: 300, y: 220 }, size: 12, collected: false, value: 10 },
      { id: 'coin3', position: { x: 450, y: 170 }, size: 12, collected: false, value: 10 },
      { id: 'coin4', position: { x: 600, y: 120 }, size: 12, collected: false, value: 10 },
      { id: 'coin5', position: { x: 350, y: 320 }, size: 12, collected: false, value: 10 },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 300, y: 320 }, size: { width: 32, height: 32 }, direction: 1, speed: 2, range: { x: 100, y: 0 }, startPosition: { x: 300, y: 320 } },
    ],
    powerUps: [
      { id: 'powerup1', type: 'speed', position: { x: 200, y: 270 }, size: 14, collected: false, duration: POWERUP_DURATIONS.speed, value: POWERUP_VALUES.speed },
    ],
    backgroundColor: '#1a1a2e',
    gravity: DEFAULT_GRAVITY,
    maxVelocity: DEFAULT_MAX_VELOCITY,
    jumpStrength: DEFAULT_JUMP_STRENGTH,
    moveSpeed: DEFAULT_MOVE_SPEED,
    difficulty: 'easy',
  },
  {
    id: 'level2',
    name: 'Adventure',
    width: 1200,
    height: 500,
    startPosition: { x: 50, y: 450 },
    exitPosition: { x: 1150, y: 50 },
    platforms: [
      { id: 'ground', position: { x: 0, y: 480 }, size: { width: 1200, height: 20 }, type: 'solid', startPosition: { x: 0, y: 480 } },
      { id: 'platform1', position: { x: 100, y: 400 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 100, y: 400 } },
      { id: 'platform2', position: { x: 250, y: 350 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 250, y: 350 } },
      { id: 'platform3', position: { x: 400, y: 300 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 400, y: 300 } },
      { id: 'platform4', position: { x: 550, y: 250 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 550, y: 250 } },
      { id: 'platform5', position: { x: 700, y: 200 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 700, y: 200 } },
      { id: 'platform6', position: { x: 850, y: 150 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 850, y: 150 } },
      { id: 'platform7', position: { x: 1000, y: 100 }, size: { width: 80, height: 20 }, type: 'solid', startPosition: { x: 1000, y: 100 } },
      { id: 'bounce1', position: { x: 300, y: 450 }, size: { width: 60, height: 20 }, type: 'bounce', startPosition: { x: 300, y: 450 } },
      { id: 'bounce2', position: { x: 700, y: 400 }, size: { width: 60, height: 20 }, type: 'bounce', startPosition: { x: 700, y: 400 } },
      { id: 'moving1', position: { x: 200, y: 300 }, size: { width: 60, height: 20 }, type: 'moving', speed: 1.5, direction: 1, range: 200, startPosition: { x: 200, y: 300 } },
      { id: 'moving2', position: { x: 500, y: 200 }, size: { width: 60, height: 20 }, type: 'moving', speed: 2, direction: -1, range: 150, startPosition: { x: 500, y: 200 } },
      { id: 'checkpoint1', position: { x: 400, y: 400 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 400, y: 400 }, checkpointId: 'cp1' },
      { id: 'checkpoint2', position: { x: 750, y: 250 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 750, y: 250 }, checkpointId: 'cp2' },
    ],
    coins: [
      { id: 'coin1', position: { x: 140, y: 370 }, size: 10, collected: false, value: 10 },
      { id: 'coin2', position: { x: 290, y: 320 }, size: 10, collected: false, value: 10 },
      { id: 'coin3', position: { x: 440, y: 270 }, size: 10, collected: false, value: 10 },
      { id: 'coin4', position: { x: 590, y: 220 }, size: 10, collected: false, value: 10 },
      { id: 'coin5', position: { x: 740, y: 170 }, size: 10, collected: false, value: 10 },
      { id: 'coin6', position: { x: 890, y: 120 }, size: 10, collected: false, value: 10 },
      { id: 'coin7', position: { x: 1040, y: 70 }, size: 10, collected: false, value: 10 },
      { id: 'coin8', position: { x: 330, y: 420 }, size: 10, collected: false, value: 10 },
      { id: 'coin9', position: { x: 730, y: 370 }, size: 10, collected: false, value: 10 },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 300, y: 420 }, size: { width: 32, height: 32 }, direction: 1, speed: 2, range: { x: 150, y: 0 }, startPosition: { x: 300, y: 420 } },
      { id: 'enemy2', type: 'patrol', position: { x: 700, y: 370 }, size: { width: 32, height: 32 }, direction: -1, speed: 1.5, range: { x: 100, y: 0 }, startPosition: { x: 700, y: 370 } },
      { id: 'enemy3', type: 'static', position: { x: 500, y: 280 }, size: { width: 32, height: 32 }, direction: 0, speed: 0, startPosition: { x: 500, y: 280 } },
      { id: 'enemy4', type: 'jump', position: { x: 900, y: 120 }, size: { width: 28, height: 28 }, direction: 1, speed: 2, startPosition: { x: 900, y: 120 }, jumpCooldown: 0, jumpForce: -8 },
    ],
    powerUps: [
      { id: 'powerup1', type: 'speed', position: { x: 200, y: 370 }, size: 14, collected: false, duration: POWERUP_DURATIONS.speed, value: POWERUP_VALUES.speed },
      { id: 'powerup2', type: 'jump', position: { x: 600, y: 220 }, size: 14, collected: false, duration: POWERUP_DURATIONS.jump, value: POWERUP_VALUES.jump },
      { id: 'powerup3', type: 'coinMultiplier', position: { x: 1000, y: 70 }, size: 14, collected: false, duration: POWERUP_DURATIONS.coinMultiplier, value: POWERUP_VALUES.coinMultiplier },
    ],
    backgroundColor: '#16213e',
    gravity: DEFAULT_GRAVITY,
    maxVelocity: DEFAULT_MAX_VELOCITY,
    jumpStrength: DEFAULT_JUMP_STRENGTH,
    moveSpeed: DEFAULT_MOVE_SPEED,
    difficulty: 'medium',
  },
  {
    id: 'level3',
    name: 'Hard Mode',
    width: 1000,
    height: 600,
    startPosition: { x: 50, y: 550 },
    exitPosition: { x: 950, y: 50 },
    platforms: [
      { id: 'ground', position: { x: 0, y: 580 }, size: { width: 1000, height: 20 }, type: 'solid', startPosition: { x: 0, y: 580 } },
      { id: 'platform1', position: { x: 100, y: 500 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 100, y: 500 } },
      { id: 'platform2', position: { x: 200, y: 450 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 200, y: 450 } },
      { id: 'platform3', position: { x: 300, y: 400 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 300, y: 400 } },
      { id: 'platform4', position: { x: 400, y: 350 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 400, y: 350 } },
      { id: 'platform5', position: { x: 500, y: 300 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 500, y: 300 } },
      { id: 'platform6', position: { x: 600, y: 250 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 600, y: 250 } },
      { id: 'platform7', position: { x: 700, y: 200 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 700, y: 200 } },
      { id: 'platform8', position: { x: 800, y: 150 }, size: { width: 60, height: 20 }, type: 'solid', startPosition: { x: 800, y: 150 } },
      { id: 'bounce1', position: { x: 200, y: 550 }, size: { width: 50, height: 20 }, type: 'bounce', startPosition: { x: 200, y: 550 } },
      { id: 'moving1', position: { x: 150, y: 400 }, size: { width: 50, height: 20 }, type: 'moving', speed: 3, direction: 1, range: 200, startPosition: { x: 150, y: 400 } },
      { id: 'moving2', position: { x: 450, y: 250 }, size: { width: 50, height: 20 }, type: 'moving', speed: 2.5, direction: -1, range: 150, startPosition: { x: 450, y: 250 } },
      { id: 'disappearing1', position: { x: 300, y: 500 }, size: { width: 50, height: 20 }, type: 'disappearing', startPosition: { x: 300, y: 500 } },
      { id: 'checkpoint1', position: { x: 300, y: 450 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 300, y: 450 }, checkpointId: 'cp1' },
      { id: 'checkpoint2', position: { x: 600, y: 250 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 600, y: 250 }, checkpointId: 'cp2' },
    ],
    coins: [
      { id: 'coin1', position: { x: 130, y: 470 }, size: 8, collected: false, value: 15 },
      { id: 'coin2', position: { x: 230, y: 420 }, size: 8, collected: false, value: 15 },
      { id: 'coin3', position: { x: 330, y: 370 }, size: 8, collected: false, value: 15 },
      { id: 'coin4', position: { x: 430, y: 320 }, size: 8, collected: false, value: 15 },
      { id: 'coin5', position: { x: 530, y: 270 }, size: 8, collected: false, value: 15 },
      { id: 'coin6', position: { x: 630, y: 220 }, size: 8, collected: false, value: 15 },
      { id: 'coin7', position: { x: 730, y: 170 }, size: 8, collected: false, value: 15 },
      { id: 'coin8', position: { x: 830, y: 120 }, size: 8, collected: false, value: 15 },
      { id: 'coin9', position: { x: 225, y: 520 }, size: 8, collected: false, value: 15 },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 200, y: 520 }, size: { width: 28, height: 28 }, direction: 1, speed: 3, range: { x: 200, y: 0 }, startPosition: { x: 200, y: 520 } },
      { id: 'enemy2', type: 'patrol', position: { x: 450, y: 330 }, size: { width: 28, height: 28 }, direction: -1, speed: 2.5, range: { x: 150, y: 0 }, startPosition: { x: 450, y: 330 } },
      { id: 'enemy3', type: 'jump', position: { x: 600, y: 220 }, size: { width: 28, height: 28 }, direction: 1, speed: 2, startPosition: { x: 600, y: 220 }, jumpCooldown: 0, jumpForce: -8 },
      { id: 'enemy4', type: 'static', position: { x: 800, y: 120 }, size: { width: 28, height: 28 }, direction: 0, speed: 0, startPosition: { x: 800, y: 120 } },
      { id: 'enemy5', type: 'chase', position: { x: 500, y: 280 }, size: { width: 30, height: 30 }, direction: 1, speed: 3.5, startPosition: { x: 500, y: 280 }, chaseRange: 300 },
    ],
    powerUps: [
      { id: 'powerup1', type: 'invincibility', position: { x: 250, y: 470 }, size: 14, collected: false, duration: POWERUP_DURATIONS.invincibility },
      { id: 'powerup2', type: 'extraLife', position: { x: 550, y: 270 }, size: 14, collected: false, duration: 0 },
      { id: 'powerup3', type: 'speed', position: { x: 350, y: 520 }, size: 14, collected: false, duration: POWERUP_DURATIONS.speed, value: POWERUP_VALUES.speed },
    ],
    backgroundColor: '#0f3460',
    gravity: DEFAULT_GRAVITY * 1.2,
    maxVelocity: { x: DEFAULT_MAX_VELOCITY.x * 1.2, y: DEFAULT_MAX_VELOCITY.y * 1.2 },
    jumpStrength: DEFAULT_JUMP_STRENGTH * 1.1,
    moveSpeed: DEFAULT_MOVE_SPEED * 1.1,
    difficulty: 'hard',
  },
  {
    id: 'level4',
    name: 'Advanced Challenge',
    width: 1400,
    height: 600,
    startPosition: { x: 50, y: 550 },
    exitPosition: { x: 1350, y: 50 },
    platforms: [
      { id: 'ground', position: { x: 0, y: 580 }, size: { width: 1400, height: 20 }, type: 'solid', startPosition: { x: 0, y: 580 } },
      { id: 'platform1', position: { x: 100, y: 500 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 100, y: 500 } },
      { id: 'platform2', position: { x: 200, y: 450 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 200, y: 450 } },
      { id: 'platform3', position: { x: 300, y: 400 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 300, y: 400 } },
      { id: 'platform4', position: { x: 450, y: 350 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 450, y: 350 } },
      { id: 'platform5', position: { x: 600, y: 300 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 600, y: 300 } },
      { id: 'platform6', position: { x: 750, y: 250 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 750, y: 250 } },
      { id: 'platform7', position: { x: 900, y: 200 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 900, y: 200 } },
      { id: 'platform8', position: { x: 1050, y: 150 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 1050, y: 150 } },
      { id: 'platform9', position: { x: 1200, y: 100 }, size: { width: 50, height: 20 }, type: 'solid', startPosition: { x: 1200, y: 100 } },
      { id: 'bounce1', position: { x: 250, y: 550 }, size: { width: 40, height: 20 }, type: 'bounce', startPosition: { x: 250, y: 550 } },
      { id: 'bounce2', position: { x: 700, y: 450 }, size: { width: 40, height: 20 }, type: 'bounce', startPosition: { x: 700, y: 450 } },
      { id: 'moving1', position: { x: 150, y: 450 }, size: { width: 40, height: 20 }, type: 'moving', speed: 4, direction: 1, range: 250, startPosition: { x: 150, y: 450 } },
      { id: 'moving2', position: { x: 500, y: 300 }, size: { width: 40, height: 20 }, type: 'moving', speed: 3, direction: -1, range: 200, startPosition: { x: 500, y: 300 } },
      { id: 'disappearing1', position: { x: 400, y: 500 }, size: { width: 40, height: 20 }, type: 'disappearing', startPosition: { x: 400, y: 500 } },
      { id: 'disappearing2', position: { x: 800, y: 400 }, size: { width: 40, height: 20 }, type: 'disappearing', startPosition: { x: 800, y: 400 } },
      { id: 'checkpoint1', position: { x: 300, y: 450 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 300, y: 450 }, checkpointId: 'cp1' },
      { id: 'checkpoint2', position: { x: 800, y: 300 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 800, y: 300 }, checkpointId: 'cp2' },
    ],
    coins: [
      { id: 'coin1', position: { x: 125, y: 470 }, size: 10, collected: false, value: 20 },
      { id: 'coin2', position: { x: 225, y: 420 }, size: 10, collected: false, value: 20 },
      { id: 'coin3', position: { x: 325, y: 370 }, size: 10, collected: false, value: 20 },
      { id: 'coin4', position: { x: 475, y: 320 }, size: 10, collected: false, value: 20 },
      { id: 'coin5', position: { x: 625, y: 270 }, size: 10, collected: false, value: 20 },
      { id: 'coin6', position: { x: 775, y: 220 }, size: 10, collected: false, value: 20 },
      { id: 'coin7', position: { x: 925, y: 170 }, size: 10, collected: false, value: 20 },
      { id: 'coin8', position: { x: 1075, y: 120 }, size: 10, collected: false, value: 20 },
      { id: 'coin9', position: { x: 1225, y: 70 }, size: 10, collected: false, value: 20 },
      { id: 'coin10', position: { x: 270, y: 520 }, size: 10, collected: false, value: 20 },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 200, y: 520 }, size: { width: 28, height: 28 }, direction: 1, speed: 4, range: { x: 300, y: 0 }, startPosition: { x: 200, y: 520 } },
      { id: 'enemy2', type: 'patrol', position: { x: 500, y: 330 }, size: { width: 28, height: 28 }, direction: -1, speed: 3, range: { x: 200, y: 0 }, startPosition: { x: 500, y: 330 } },
      { id: 'enemy3', type: 'jump', position: { x: 700, y: 220 }, size: { width: 28, height: 28 }, direction: 1, speed: 2.5, startPosition: { x: 700, y: 220 }, jumpCooldown: 0, jumpForce: -9 },
      { id: 'enemy4', type: 'chase', position: { x: 600, y: 280 }, size: { width: 30, height: 30 }, direction: 1, speed: 4, startPosition: { x: 600, y: 280 }, chaseRange: 350 },
      { id: 'enemy5', type: 'chase', position: { x: 1000, y: 170 }, size: { width: 30, height: 30 }, direction: 1, speed: 3.5, startPosition: { x: 1000, y: 170 }, chaseRange: 400 },
      { id: 'enemy6', type: 'static', position: { x: 1200, y: 70 }, size: { width: 28, height: 28 }, direction: 0, speed: 0, startPosition: { x: 1200, y: 70 } },
    ],
    powerUps: [
      { id: 'powerup1', type: 'jump', position: { x: 350, y: 420 }, size: 14, collected: false, duration: POWERUP_DURATIONS.jump, value: POWERUP_VALUES.jump },
      { id: 'powerup2', type: 'invincibility', position: { x: 800, y: 370 }, size: 14, collected: false, duration: POWERUP_DURATIONS.invincibility },
      { id: 'powerup3', type: 'coinMultiplier', position: { x: 1100, y: 170 }, size: 14, collected: false, duration: POWERUP_DURATIONS.coinMultiplier, value: POWERUP_VALUES.coinMultiplier },
      { id: 'powerup4', type: 'speed', position: { x: 270, y: 520 }, size: 14, collected: false, duration: POWERUP_DURATIONS.speed, value: POWERUP_VALUES.speed },
    ],
    backgroundColor: '#0d1b2a',
    gravity: DEFAULT_GRAVITY * 1.3,
    maxVelocity: { x: DEFAULT_MAX_VELOCITY.x * 1.3, y: DEFAULT_MAX_VELOCITY.y * 1.3 },
    jumpStrength: DEFAULT_JUMP_STRENGTH * 1.2,
    moveSpeed: DEFAULT_MOVE_SPEED * 1.2,
    difficulty: 'hard',
  },
  {
    id: 'level5',
    name: 'Expert Gauntlet',
    width: 1200,
    height: 700,
    startPosition: { x: 50, y: 650 },
    exitPosition: { x: 1150, y: 50 },
    platforms: [
      { id: 'ground', position: { x: 0, y: 680 }, size: { width: 1200, height: 20 }, type: 'solid', startPosition: { x: 0, y: 680 } },
      { id: 'platform1', position: { x: 100, y: 600 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 100, y: 600 } },
      { id: 'platform2', position: { x: 200, y: 550 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 200, y: 550 } },
      { id: 'platform3', position: { x: 300, y: 500 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 300, y: 500 } },
      { id: 'platform4', position: { x: 400, y: 450 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 400, y: 450 } },
      { id: 'platform5', position: { x: 500, y: 400 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 500, y: 400 } },
      { id: 'platform6', position: { x: 600, y: 350 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 600, y: 350 } },
      { id: 'platform7', position: { x: 700, y: 300 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 700, y: 300 } },
      { id: 'platform8', position: { x: 800, y: 250 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 800, y: 250 } },
      { id: 'platform9', position: { x: 900, y: 200 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 900, y: 200 } },
      { id: 'platform10', position: { x: 1000, y: 150 }, size: { width: 40, height: 20 }, type: 'solid', startPosition: { x: 1000, y: 150 } },
      { id: 'bounce1', position: { x: 250, y: 650 }, size: { width: 35, height: 20 }, type: 'bounce', startPosition: { x: 250, y: 650 } },
      { id: 'bounce2', position: { x: 600, y: 550 }, size: { width: 35, height: 20 }, type: 'bounce', startPosition: { x: 600, y: 550 } },
      { id: 'bounce3', position: { x: 950, y: 400 }, size: { width: 35, height: 20 }, type: 'bounce', startPosition: { x: 950, y: 400 } },
      { id: 'moving1', position: { x: 150, y: 500 }, size: { width: 35, height: 20 }, type: 'moving', speed: 5, direction: 1, range: 300, startPosition: { x: 150, y: 500 } },
      { id: 'moving2', position: { x: 500, y: 350 }, size: { width: 35, height: 20 }, type: 'moving', speed: 4, direction: -1, range: 250, startPosition: { x: 500, y: 350 } },
      { id: 'moving3', position: { x: 850, y: 200 }, size: { width: 35, height: 20 }, type: 'moving', speed: 3.5, direction: 1, range: 200, startPosition: { x: 850, y: 200 } },
      { id: 'disappearing1', position: { x: 300, y: 600 }, size: { width: 35, height: 20 }, type: 'disappearing', startPosition: { x: 300, y: 600 } },
      { id: 'disappearing2', position: { x: 600, y: 450 }, size: { width: 35, height: 20 }, type: 'disappearing', startPosition: { x: 600, y: 450 } },
      { id: 'disappearing3', position: { x: 900, y: 300 }, size: { width: 35, height: 20 }, type: 'disappearing', startPosition: { x: 900, y: 300 } },
      { id: 'checkpoint1', position: { x: 300, y: 550 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 300, y: 550 }, checkpointId: 'cp1' },
      { id: 'checkpoint2', position: { x: 650, y: 400 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 650, y: 400 }, checkpointId: 'cp2' },
      { id: 'checkpoint3', position: { x: 950, y: 250 }, size: { width: 40, height: 20 }, type: 'checkpoint', startPosition: { x: 950, y: 250 }, checkpointId: 'cp3' },
    ],
    coins: [
      { id: 'coin1', position: { x: 120, y: 570 }, size: 8, collected: false, value: 25 },
      { id: 'coin2', position: { x: 220, y: 520 }, size: 8, collected: false, value: 25 },
      { id: 'coin3', position: { x: 320, y: 470 }, size: 8, collected: false, value: 25 },
      { id: 'coin4', position: { x: 420, y: 420 }, size: 8, collected: false, value: 25 },
      { id: 'coin5', position: { x: 520, y: 370 }, size: 8, collected: false, value: 25 },
      { id: 'coin6', position: { x: 620, y: 320 }, size: 8, collected: false, value: 25 },
      { id: 'coin7', position: { x: 720, y: 270 }, size: 8, collected: false, value: 25 },
      { id: 'coin8', position: { x: 820, y: 220 }, size: 8, collected: false, value: 25 },
      { id: 'coin9', position: { x: 920, y: 170 }, size: 8, collected: false, value: 25 },
      { id: 'coin10', position: { x: 1020, y: 120 }, size: 8, collected: false, value: 25 },
      { id: 'coin11', position: { x: 270, y: 620 }, size: 8, collected: false, value: 25 },
      { id: 'coin12', position: { x: 550, y: 470 }, size: 8, collected: false, value: 25 },
      { id: 'coin13', position: { x: 870, y: 320 }, size: 8, collected: false, value: 25 },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 200, y: 620 }, size: { width: 26, height: 26 }, direction: 1, speed: 5, range: { x: 300, y: 0 }, startPosition: { x: 200, y: 620 } },
      { id: 'enemy2', type: 'patrol', position: { x: 500, y: 420 }, size: { width: 26, height: 26 }, direction: -1, speed: 4, range: { x: 250, y: 0 }, startPosition: { x: 500, y: 420 } },
      { id: 'enemy3', type: 'jump', position: { x: 700, y: 320 }, size: { width: 26, height: 26 }, direction: 1, speed: 3, startPosition: { x: 700, y: 320 }, jumpCooldown: 0, jumpForce: -10 },
      { id: 'enemy4', type: 'chase', position: { x: 550, y: 380 }, size: { width: 28, height: 28 }, direction: 1, speed: 5, startPosition: { x: 550, y: 380 }, chaseRange: 400 },
      { id: 'enemy5', type: 'chase', position: { x: 850, y: 270 }, size: { width: 28, height: 28 }, direction: 1, speed: 4.5, startPosition: { x: 850, y: 270 }, chaseRange: 450 },
      { id: 'enemy6', type: 'chase', position: { x: 1050, y: 170 }, size: { width: 28, height: 28 }, direction: 1, speed: 4, startPosition: { x: 1050, y: 170 }, chaseRange: 350 },
      { id: 'enemy7', type: 'static', position: { x: 300, y: 520 }, size: { width: 26, height: 26 }, direction: 0, speed: 0, startPosition: { x: 300, y: 520 } },
      { id: 'enemy8', type: 'jump', position: { x: 900, y: 220 }, size: { width: 26, height: 26 }, direction: 1, speed: 3.5, startPosition: { x: 900, y: 220 }, jumpCooldown: 0, jumpForce: -10 },
    ],
    powerUps: [
      { id: 'powerup1', type: 'extraLife', position: { x: 350, y: 520 }, size: 14, collected: false, duration: 0 },
      { id: 'powerup2', type: 'speed', position: { x: 650, y: 370 }, size: 14, collected: false, duration: POWERUP_DURATIONS.speed, value: POWERUP_VALUES.speed },
      { id: 'powerup3', type: 'jump', position: { x: 1000, y: 170 }, size: 14, collected: false, duration: POWERUP_DURATIONS.jump, value: POWERUP_VALUES.jump },
      { id: 'powerup4', type: 'invincibility', position: { x: 270, y: 620 }, size: 14, collected: false, duration: POWERUP_DURATIONS.invincibility },
      { id: 'powerup5', type: 'coinMultiplier', position: { x: 900, y: 320 }, size: 14, collected: false, duration: POWERUP_DURATIONS.coinMultiplier, value: POWERUP_VALUES.coinMultiplier },
    ],
    backgroundColor: '#0a0a1a',
    gravity: DEFAULT_GRAVITY * 1.5,
    maxVelocity: { x: DEFAULT_MAX_VELOCITY.x * 1.4, y: DEFAULT_MAX_VELOCITY.y * 1.4 },
    jumpStrength: DEFAULT_JUMP_STRENGTH * 1.3,
    moveSpeed: DEFAULT_MOVE_SPEED * 1.3,
    difficulty: 'expert',
  },
]

// Game modes configuration
const GAME_MODES: Record<GameMode, { name: string; description: string; timeLimit?: number }> = {
  standard: { name: 'Standard', description: 'Complete all levels. Last player standing wins.' },
  timeTrial: { name: 'Time Trial', description: 'Complete the level as fast as possible.', timeLimit: 120000 },
  survival: { name: 'Survival', description: 'Survive as long as possible. Collect coins for bonus points.' },
  deathmatch: { name: 'Deathmatch', description: 'Kill other players by pushing them off platforms. Last alive wins.' },
  coinRush: { name: 'Coin Rush', description: 'Collect as many coins as possible within the time limit.', timeLimit: 60000 },
}

function getLevel(id: string): Level | undefined {
  return DEFAULT_LEVELS.find((l) => l.id === id)
}

function getNextLevel(currentLevelId: string): Level | undefined {
  const currentIndex = DEFAULT_LEVELS.findIndex((l) => l.id === currentLevelId)
  if (currentIndex === -1 || currentIndex >= DEFAULT_LEVELS.length - 1) return undefined
  return DEFAULT_LEVELS[currentIndex + 1]
}

function getLevelByDifficulty(difficulty: string): Level | undefined {
  return DEFAULT_LEVELS.find((l) => l.difficulty === difficulty)
}

function getRandomLevel(): Level {
  return DEFAULT_LEVELS[Math.floor(Math.random() * DEFAULT_LEVELS.length)]
}

// --- Collision Detection ---
function checkAABBCollision(rect1: { position: Point; size: Size }, rect2: { position: Point; size: Size }): boolean {
  return (
    rect1.position.x < rect2.position.x + rect2.size.width &&
    rect1.position.x + rect1.size.width > rect2.position.x &&
    rect1.position.y < rect2.position.y + rect2.size.height &&
    rect1.position.y + rect1.size.height > rect2.position.y
  )
}

function checkPointInRect(point: Point, rect: { position: Point; size: Size }): boolean {
  return (
    point.x >= rect.position.x &&
    point.x <= rect.position.x + rect.size.width &&
    point.y >= rect.position.y &&
    point.y <= rect.position.y + rect.size.height
  )
}

function getDistance(p1: Point, p2: Point): number {
  return Math.sqrt((p2.x - p1.x) ** 2 + (p2.y - p1.y) ** 2)
}

// --- Game Class ---
class RoomPlatformerGame implements Game {
  id: string
  roomId: string
  level: Level
  players: Map<string, PlayerState>
  startedAt: number | null = null
  finished: boolean = false
  winnerId: string | null = null
  loop: ReturnType<typeof setInterval> | null = null
  gameMode: GameMode
  timeRemaining: number
  private timeLimit: number

  constructor(roomId: string, levelId: string = 'level1', gameMode: GameMode = 'standard') {
    this.id = randomUUID()
    this.roomId = roomId
    this.level = getLevel(levelId) || DEFAULT_LEVELS[0]
    this.players = new Map()
    this.gameMode = gameMode
    this.timeLimit = GAME_MODES[gameMode]?.timeLimit || 0
    this.timeRemaining = this.timeLimit
  }

  addPlayer(userId: string, name: string, color: string): void {
    if (this.players.has(userId)) return

    const player: PlayerState = {
      id: userId,
      name,
      color,
      position: { ...this.level.startPosition },
      velocity: { vx: 0, vy: 0 },
      size: { ...PLAYER_SIZE },
      onGround: false,
      jumping: false,
      facingRight: true,
      coins: 0,
      lives: 3,
      dead: false,
      finished: false,
      finishTime: null,
      score: 0,
      activePowerUps: [],
      invincible: false,
      powerUpIndicator: null,
      checkpoints: [],
      lastCheckpoint: null,
      respawnPosition: null,
    }

    this.players.set(userId, player)
    this.broadcast()
  }

  removePlayer(userId: string): void {
    const player = this.players.get(userId)
    if (player) {
      // Award score based on coins
      player.score += player.coins * 10
    }
    this.players.delete(userId)
    this.broadcast()
  }

  setInput(userId: string, input: { left?: boolean; right?: boolean; jump?: boolean }): void {
    const player = this.players.get(userId)
    if (!player || player.dead || player.finished) return

    // Apply power-up effects to movement
    const speedMultiplier = this.getPowerUpMultiplier(player, 'speed')
    const currentMoveSpeed = this.level.moveSpeed * speedMultiplier

    // Horizontal movement
    if (input.left) {
      player.velocity.vx = -currentMoveSpeed
      player.facingRight = false
    } else if (input.right) {
      player.velocity.vx = currentMoveSpeed
      player.facingRight = true
    } else {
      // Friction
      player.velocity.vx *= 0.85
      if (Math.abs(player.velocity.vx) < 0.1) {
        player.velocity.vx = 0
      }
    }

    // Jump
    if (input.jump && player.onGround && !player.jumping) {
      const jumpMultiplier = this.getPowerUpMultiplier(player, 'jump')
      player.velocity.vy = this.level.jumpStrength * jumpMultiplier
      player.onGround = false
      player.jumping = true
    }
  }

  private getPowerUpMultiplier(player: PlayerState, type: string): number {
    const now = Date.now()
    for (const powerUp of player.activePowerUps) {
      if (powerUp.endTime > now && powerUp.type === type) {
        return powerUp.value || POWERUP_VALUES[type as keyof typeof POWERUP_VALUES]
      }
    }
    return 1
  }

  private hasActivePowerUp(player: PlayerState, type: string): boolean {
    const now = Date.now()
    return player.activePowerUps.some((p) => p.endTime > now && p.type === type)
  }

  private getCoinMultiplier(player: PlayerState): number {
    const now = Date.now()
    for (const powerUp of player.activePowerUps) {
      if (powerUp.endTime > now && powerUp.type === 'coinMultiplier') {
        return powerUp.value || POWERUP_VALUES.coinMultiplier
      }
    }
    return 1
  }

  start(): void {
    if (this.players.size === 0) return

    this.startedAt = Date.now()
    this.finished = false
    this.winnerId = null
    this.timeRemaining = this.timeLimit

    // Reset players
    for (const [userId, player] of this.players) {
      player.position = { ...this.level.startPosition }
      player.velocity = { vx: 0, vy: 0 }
      player.onGround = false
      player.jumping = false
      player.coins = 0
      player.lives = 3
      player.dead = false
      player.finished = false
      player.finishTime = null
      player.score = 0
      player.activePowerUps = []
      player.invincible = false
      player.powerUpIndicator = null
      player.checkpoints = []
      player.lastCheckpoint = null
      player.respawnPosition = null
    }

    // Reset collectibles
    for (const coin of this.level.coins) {
      coin.collected = false
      coin.collectedBy = undefined
    }

    for (const powerUp of this.level.powerUps) {
      powerUp.collected = false
      powerUp.collectedBy = undefined
    }

    // Reset enemies
    for (const enemy of this.level.enemies) {
      if (enemy.type === 'patrol' || enemy.type === 'jump' || enemy.type === 'chase') {
        enemy.position = { ...enemy.startPosition }
        enemy.direction = enemy.direction > 0 ? 1 : -1
      }
    }

    this.broadcast()

    if (this.loop) clearInterval(this.loop)
    this.loop = setInterval(() => this.tick(), TICK_RATE)
  }

  tick(): void {
    if (this.finished) {
      if (this.loop) clearInterval(this.loop)
      this.loop = null
      return
    }

    // Update time remaining for timed modes
    if (this.timeLimit > 0) {
      const elapsed = Date.now() - (this.startedAt || 0)
      this.timeRemaining = Math.max(0, this.timeLimit - elapsed)

      if (this.timeRemaining <= 0) {
        this.finished = true
        // In time trial and coin rush, highest score wins
        const players = Array.from(this.players.values())
        if (players.length > 0) {
          const winner = players.reduce((a, b) => (b.score || 0) > (a.score || 0) ? b : a)
          this.winnerId = winner.id
        }
        this.broadcast()
        if (this.loop) clearInterval(this.loop)
        this.loop = null
        return
      }
    }

    // Update power-ups (remove expired ones)
    for (const [userId, player] of this.players) {
      const now = Date.now()
      player.activePowerUps = player.activePowerUps.filter((p) => p.endTime > now)
      player.invincible = this.hasActivePowerUp(player, 'invincibility')
      
      // Update power-up indicator
      const active = player.activePowerUps.find((p) => p.endTime > now)
      player.powerUpIndicator = active ? active.type : null
    }

    // Update platforms
    this.updatePlatforms()

    // Update enemies
    this.updateEnemies()

    // Update players
    for (const [userId, player] of this.players) {
      if (player.dead) continue

      // Apply gravity
      player.velocity.vy += this.level.gravity

      // Clamp velocity
      const maxVx = this.level.maxVelocity.x * (this.getPowerUpMultiplier(player, 'speed'))
      const maxVy = this.level.maxVelocity.y
      player.velocity.vx = Math.max(-maxVx, Math.min(maxVx, player.velocity.vx))
      player.velocity.vy = Math.max(-maxVy, Math.min(maxVy, player.velocity.vy))

      // Calculate new position
      const newX = player.position.x + player.velocity.vx
      const newY = player.position.y + player.velocity.vy

      // Store old position for collision response
      const oldPosition = { ...player.position }

      // Update position
      player.position.x = newX
      player.position.y = newY

      // Check bounds
      if (player.position.x < 0) {
        player.position.x = 0
        player.velocity.vx = 0
      }
      if (player.position.x + player.size.width > this.level.width) {
        player.position.x = this.level.width - player.size.width
        player.velocity.vx = 0
      }
      if (player.position.y < 0) {
        player.position.y = 0
        player.velocity.vy = 0
      }

      // Check platform collisions
      player.onGround = false
      for (const platform of this.level.platforms) {
        if (checkAABBCollision(player, platform)) {
          // Calculate overlap
          const overlapX = Math.min(
            player.position.x + player.size.width - platform.position.x,
            platform.position.x + platform.size.width - player.position.x
          )
          const overlapY = Math.min(
            player.position.y + player.size.height - platform.position.y,
            platform.position.y + platform.size.height - player.position.y
          )

          // Resolve collision
          if (overlapY < overlapX) {
            // Vertical collision
            if (player.velocity.vy > 0 && player.position.y + player.size.height - oldPosition.y > platform.position.y + platform.size.height - player.position.y) {
              // Landing on top of platform
              player.position.y = platform.position.y - player.size.height
              player.velocity.vy = 0
              player.onGround = true
              player.jumping = false

              // Bounce platform
              if (platform.type === 'bounce') {
                player.velocity.vy = -14
                player.onGround = false
              }

              // Checkpoint
              if (platform.type === 'checkpoint' && platform.checkpointId && !player.checkpoints.includes(platform.checkpointId)) {
                player.checkpoints.push(platform.checkpointId)
                player.lastCheckpoint = platform.checkpointId
                player.respawnPosition = { ...platform.position }
              }
            } else if (player.velocity.vy < 0) {
              // Hitting from below
              player.position.y = platform.position.y + platform.size.height
              player.velocity.vy = 0
            }
          } else {
            // Horizontal collision
            if (player.velocity.vx > 0) {
              player.position.x = platform.position.x - player.size.width
            } else if (player.velocity.vx < 0) {
              player.position.x = platform.position.x + platform.size.width
            }
            player.velocity.vx = 0
          }
        }
      }

      // Check if player fell out of bounds
      if (player.position.y > this.level.height + 100) {
        this.handlePlayerDeath(userId, 'fall')
        continue
      }

      // Check coin collection
      for (const coin of this.level.coins) {
        if (!coin.collected && getDistance(player.position, coin.position) < COLLECT_RADIUS + coin.size) {
          coin.collected = true
          coin.collectedBy = userId
          const multiplier = this.getCoinMultiplier(player)
          player.coins += Math.floor((coin.value || 10) * multiplier)
          player.score += Math.floor((coin.value || 10) * multiplier * 2) // Score is 2x coin value
        }
      }

      // Check power-up collection
      for (const powerUp of this.level.powerUps) {
        if (!powerUp.collected && getDistance(player.position, powerUp.position) < POWERUP_RADIUS + powerUp.size) {
          powerUp.collected = true
          powerUp.collectedBy = userId
          this.activatePowerUp(player, powerUp)
        }
      }

      // Check enemy collision
      if (!player.invincible) {
        for (const enemy of this.level.enemies) {
          if (checkAABBCollision(player, enemy)) {
            // Check if player is stomping enemy (from above)
            if (player.velocity.vy > 0 && player.position.y + player.size.height - oldPosition.y > enemy.position.y) {
              // Player is stomping enemy
              player.velocity.vy = -12 // Small bounce
              player.score += 100 // Bonus for stomping
              
              // Remove enemy temporarily (respawn after delay)
              enemy.position.y = -1000
              setTimeout(() => {
                enemy.position = { ...enemy.startPosition }
                this.broadcast()
              }, 5000)
            } else {
              // Player gets hurt
              this.handlePlayerDamage(userId)
            }
          }
        }
      }

      // In deathmatch mode, check for player-player collisions
      if (this.gameMode === 'deathmatch') {
        for (const [otherId, otherPlayer] of this.players) {
          if (otherId === userId || otherPlayer.dead) continue
          
          // Check if players collide and one is falling
          if (checkAABBCollision(player, otherPlayer)) {
            // If player is above and falling onto other player
            if (player.velocity.vy > 0 && player.position.y + player.size.height - oldPosition.y > otherPlayer.position.y) {
              // Player stomps other player (only in deathmatch)
              player.velocity.vy = -10
              this.handlePlayerDamage(otherId)
              player.score += 50
            }
          }
        }
      }

      // Check exit
      if (checkPointInRect(player.position, { position: this.level.exitPosition, size: { width: 40, height: this.level.height } })) {
        player.finished = true
        player.finishTime = Date.now()
        player.score += 1000 // Bonus for finishing
      }
    }

    // Check for winner in standard mode
    if (this.gameMode === 'standard') {
      const finishedPlayers = Array.from(this.players.values()).filter(p => p.finished)
      if (finishedPlayers.length > 0 && finishedPlayers.length === this.players.size) {
        this.finished = true
        this.winnerId = finishedPlayers.sort((a, b) => (a.finishTime || Infinity) - (b.finishTime || Infinity))[0]?.id || null
      }
    }

    // Check for winner in deathmatch mode
    if (this.gameMode === 'deathmatch') {
      const alivePlayers = Array.from(this.players.values()).filter(p => !p.dead)
      if (alivePlayers.length <= 1 && this.players.size > 1) {
        this.finished = true
        this.winnerId = alivePlayers.length === 1 ? alivePlayers[0].id : null
      }
    }

    this.broadcast()

    if (this.finished && this.loop) {
      clearInterval(this.loop)
      this.loop = null
    }
  }

  private handlePlayerDamage(userId: string): void {
    const player = this.players.get(userId)
    if (!player || player.invincible) return

    player.lives--
    
    if (player.lives <= 0) {
      player.dead = true
      // In deathmatch, player is eliminated
      if (this.gameMode === 'deathmatch') {
        player.score -= 500 // Penalty for dying in deathmatch
      }
    } else {
      // Respawn at checkpoint or start
      if (player.lastCheckpoint && player.respawnPosition) {
        player.position = { ...player.respawnPosition }
      } else {
        player.position = { ...this.level.startPosition }
      }
      player.velocity = { vx: 0, vy: 0 }
      // Brief invincibility after respawn
      player.invincible = true
      setTimeout(() => {
        const p = this.players.get(userId)
        if (p) p.invincible = false
        this.broadcast()
      }, 2000)
    }
  }

  private handlePlayerDeath(userId: string, reason: string): void {
    const player = this.players.get(userId)
    if (!player) return

    player.lives--
    
    if (player.lives <= 0) {
      player.dead = true
      if (this.gameMode === 'deathmatch') {
        player.score -= 500
      }
    } else {
      // Respawn at checkpoint or start
      if (player.lastCheckpoint && player.respawnPosition) {
        player.position = { ...player.respawnPosition }
      } else {
        player.position = { ...this.level.startPosition }
      }
      player.velocity = { vx: 0, vy: 0 }
      // Brief invincibility after respawn
      player.invincible = true
      setTimeout(() => {
        const p = this.players.get(userId)
        if (p) p.invincible = false
        this.broadcast()
      }, 2000)
    }
  }

  private activatePowerUp(player: PlayerState, powerUp: PowerUp): void {
    const now = Date.now()
    
    switch (powerUp.type) {
      case 'speed':
      case 'jump':
      case 'coinMultiplier':
        player.activePowerUps.push({
          type: powerUp.type,
          endTime: now + (powerUp.duration || POWERUP_DURATIONS[powerUp.type]),
          value: powerUp.value,
        })
        break
        
      case 'invincibility':
        player.activePowerUps.push({
          type: 'invincibility',
          endTime: now + (powerUp.duration || POWERUP_DURATIONS.invincibility),
        })
        player.invincible = true
        break
        
      case 'extraLife':
        player.lives++
        // Extra life doesn't expire
        break
    }
    
    player.powerUpIndicator = powerUp.type
  }

  updatePlatforms(): void {
    for (const platform of this.level.platforms) {
      if (platform.type !== 'moving') continue

      if (!platform.range) continue

      platform.position.x += platform.speed! * platform.direction!

      // Check if platform reached its range limit
      const distance = platform.position.x - platform.startPosition.x
      if (Math.abs(distance) > platform.range) {
        platform.direction = -platform.direction
        platform.position.x = platform.startPosition.x + Math.sign(distance) * platform.range
      }
    }
  }

  updateEnemies(): void {
    for (const enemy of this.level.enemies) {
      if (enemy.position.y < -500) continue // Skip if off-screen (killed)

      switch (enemy.type) {
        case 'static':
          // Static enemies don't move
          break

        case 'patrol':
          if (!enemy.range) break

          enemy.position.x += enemy.speed * enemy.direction

          // Check if enemy reached patrol range
          const distance = enemy.position.x - enemy.startPosition.x
          if (Math.abs(distance) > enemy.range.x) {
            enemy.direction = -enemy.direction
            enemy.position.x = enemy.startPosition.x + Math.sign(distance) * enemy.range.x
          }
          break

        case 'jump':
          // Simple jump AI - move back and forth and jump occasionally
          enemy.position.x += enemy.speed * enemy.direction

          // Change direction at edges
          const dist = enemy.position.x - enemy.startPosition.x
          if (Math.abs(dist) > 150) {
            enemy.direction = -enemy.direction
          }

          // Occasional jump
          if (enemy.jumpCooldown && enemy.jumpCooldown > 0) {
            enemy.jumpCooldown--
          } else if (Math.random() < 0.005) {
            // Find the closest player to jump towards
            const closestPlayer = this.findClosestPlayer(enemy.position)
            if (closestPlayer) {
              const dx = closestPlayer.position.x - enemy.position.x
              enemy.direction = dx > 0 ? 1 : -1
            }
            enemy.velocity?.vy = enemy.jumpForce || -8
            enemy.jumpCooldown = 60 // 1 second cooldown
          }
          break

        case 'chase':
          // Chase the closest player
          if (!enemy.chaseRange) break

          const closestPlayer = this.findClosestPlayer(enemy.position)
          if (closestPlayer) {
            const distance = getDistance(enemy.position, closestPlayer.position)
            if (distance < enemy.chaseRange) {
              // Chase the player
              enemy.chaseTarget = closestPlayer.id
              const dx = closestPlayer.position.x - enemy.position.x
              const dy = closestPlayer.position.y - enemy.position.y
              
              if (Math.abs(dx) > 5) {
                enemy.direction = dx > 0 ? 1 : -1
                enemy.position.x += enemy.speed * enemy.direction
              }
              
              // Vertical movement (simple)
              if (Math.abs(dy) > 5 && Math.random() < 0.01) {
                // Jump towards player
                enemy.position.y += (dy > 0 ? 1 : -1) * enemy.speed
              }
            } else {
              enemy.chaseTarget = undefined
            }
          }
          break
      }
    }
  }

  private findClosestPlayer(position: Point): PlayerState | null {
    let closest: PlayerState | null = null
    let minDistance = Infinity

    for (const player of this.players.values()) {
      if (player.dead) continue
      const distance = getDistance(position, player.position)
      if (distance < minDistance) {
        minDistance = distance
        closest = player
      }
    }

    return closest
  }

  nextLevel(): Level | null {
    const next = getNextLevel(this.level.id)
    if (next) {
      this.level = next
      // Reset all coins
      for (const coin of this.level.coins) {
        coin.collected = false
        coin.collectedBy = undefined
      }
      // Reset all power-ups
      for (const powerUp of this.level.powerUps) {
        powerUp.collected = false
        powerUp.collectedBy = undefined
      }
      // Reset players
      for (const [userId, player] of this.players) {
        player.position = { ...this.level.startPosition }
        player.velocity = { vx: 0, vy: 0 }
        player.onGround = false
        player.jumping = false
        player.dead = false
        player.finished = false
        player.finishTime = null
        player.checkpoints = []
        player.lastCheckpoint = null
        player.respawnPosition = null
      }
      this.startedAt = Date.now()
      this.finished = false
      this.winnerId = null
      this.timeRemaining = this.timeLimit
      this.broadcast()
      return this.level
    }
    return null
  }

  selectLevel(levelId: string): boolean {
    const level = getLevel(levelId)
    if (!level) return false

    this.level = level
    // Reset all coins
    for (const coin of this.level.coins) {
      coin.collected = false
      coin.collectedBy = undefined
    }
    // Reset all power-ups
    for (const powerUp of this.level.powerUps) {
      powerUp.collected = false
      powerUp.collectedBy = undefined
    }
    // Reset players
    for (const [userId, player] of this.players) {
      player.position = { ...this.level.startPosition }
      player.velocity = { vx: 0, vy: 0 }
      player.onGround = false
      player.jumping = false
      player.dead = false
      player.finished = false
      player.finishTime = null
      player.checkpoints = []
      player.lastCheckpoint = null
      player.respawnPosition = null
    }
    this.startedAt = Date.now()
    this.finished = false
    this.winnerId = null
    this.timeRemaining = this.timeLimit
    this.broadcast()
    return true
  }

  setGameMode(mode: GameMode): void {
    this.gameMode = mode
    this.timeLimit = GAME_MODES[mode]?.timeLimit || 0
    this.timeRemaining = this.timeLimit
    this.broadcast()
  }

  broadcast(): void {
    broadcastInRoom(this.roomId, {
      type: 'platformer',
      payload: {
        gameId: this.id,
        gameMode: this.gameMode,
        timeRemaining: this.timeRemaining,
        level: {
          id: this.level.id,
          name: this.level.name,
          width: this.level.width,
          height: this.level.height,
          difficulty: this.level.difficulty,
          backgroundColor: this.level.backgroundColor,
        },
        players: Array.from(this.players.values()).map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          x: p.position.x,
          y: p.position.y,
          vx: p.velocity.vx,
          vy: p.velocity.vy,
          width: p.size.width,
          height: p.size.height,
          onGround: p.onGround,
          jumping: p.jumping,
          facingRight: p.facingRight,
          coins: p.coins,
          lives: p.lives,
          dead: p.dead,
          finished: p.finished,
          finishTime: p.finishTime,
          score: p.score,
          invincible: p.invincible,
          powerUpType: p.powerUpIndicator,
        })),
        platforms: this.level.platforms.map((p) => ({
          id: p.id,
          x: p.position.x,
          y: p.position.y,
          width: p.size.width,
          height: p.size.height,
          type: p.type,
          checkpointId: p.checkpointId,
        })),
        coins: this.level.coins.map((c) => ({
          id: c.id,
          x: c.position.x,
          y: c.position.y,
          size: c.size,
          collected: c.collected,
          collectedBy: c.collectedBy,
          value: c.value,
        })),
        powerUps: this.level.powerUps.map((pu) => ({
          id: pu.id,
          type: pu.type,
          x: pu.position.x,
          y: pu.position.y,
          size: pu.size,
          collected: pu.collected,
          collectedBy: pu.collectedBy,
        })),
        enemies: this.level.enemies.map((e) => ({
          id: e.id,
          type: e.type,
          x: e.position.x,
          y: e.position.y,
          width: e.size.width,
          height: e.size.height,
          direction: e.direction,
        })),
        startedAt: this.startedAt,
        finished: this.finished,
        winnerId: this.winnerId,
      },
    })
  }

  toJSON(): object {
    return {
      id: this.id,
      roomId: this.roomId,
      levelId: this.level.id,
      levelName: this.level.name,
      gameMode: this.gameMode,
      startedAt: this.startedAt,
      finished: this.finished,
      winnerId: this.winnerId,
      playerCount: this.players.size,
    }
  }

  destroy(): void {
    if (this.loop) clearInterval(this.loop)
    this.loop = null
  }
}

// --- Game Manager ---
const activeGames = new Map<string, RoomPlatformerGame>()

export function createPlatformerGame(roomId: string, levelId?: string, gameMode: GameMode = 'standard'): RoomPlatformerGame {
  const game = new RoomPlatformerGame(roomId, levelId, gameMode)
  activeGames.set(game.id, game)
  activeGames.set(roomId, game) // Index by roomId too
  return game
}

export function getPlatformerGame(roomId: string): RoomPlatformerGame | undefined {
  return activeGames.get(roomId)
}

export function getOrCreatePlatformerGame(roomId: string, levelId?: string, gameMode: GameMode = 'standard'): RoomPlatformerGame {
  let game = activeGames.get(roomId)
  if (!game) {
    game = createPlatformerGame(roomId, levelId, gameMode)
  }
  return game
}

export function destroyPlatformerGame(roomId: string): boolean {
  const game = activeGames.get(roomId)
  if (!game) return false
  game.destroy()
  activeGames.delete(roomId)
  activeGames.delete(game.id)
  return true
}

export function getAllPlatformerGames(): RoomPlatformerGame[] {
  return Array.from(activeGames.values())
}

export { RoomPlatformerGame, DEFAULT_LEVELS, getLevel, getNextLevel, GAME_MODES }
export type { Level, PlayerState, Platform, Coin, Enemy, PowerUp, GameMode, ActivePowerUp }
