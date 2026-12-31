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
}

interface Platform {
  id: string
  position: Point
  size: Size
  type: 'solid' | 'bounce' | 'moving' | 'disappearing'
  speed?: number // For moving platforms
  direction?: number // For moving platforms: 1 = right/down, -1 = left/up
  range?: number // For moving platforms
  startPosition: Point // For moving platforms
}

interface Coin {
  id: string
  position: Point
  size: number
  collected: boolean
  collectedBy?: string
}

interface Enemy {
  id: string
  type: 'static' | 'patrol' | 'jump'
  position: Point
  size: Size
  direction: number
  speed: number
  range?: Point // For patrol enemies
  startPosition: Point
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
  backgroundColor: string
  gravity: number
  maxVelocity: Point
  jumpStrength: number
  moveSpeed: number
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
}

// --- Constants ---
const PLAYER_SIZE = { width: 24, height: 40 }
const DEFAULT_GRAVITY = 0.8
const DEFAULT_MAX_VELOCITY = { x: 8, y: 15 }
const DEFAULT_JUMP_STRENGTH = -12
const DEFAULT_MOVE_SPEED = 6
const TICK_RATE = 16 // ~60fps
const COLLECT_RADIUS = 20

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
    ],
    coins: [
      { id: 'coin1', position: { x: 150, y: 270 }, size: 12, collected: false },
      { id: 'coin2', position: { x: 300, y: 220 }, size: 12, collected: false },
      { id: 'coin3', position: { x: 450, y: 170 }, size: 12, collected: false },
      { id: 'coin4', position: { x: 600, y: 120 }, size: 12, collected: false },
      { id: 'coin5', position: { x: 350, y: 320 }, size: 12, collected: false },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 300, y: 320 }, size: { width: 32, height: 32 }, direction: 1, speed: 2, range: { x: 100, y: 0 }, startPosition: { x: 300, y: 320 } },
    ],
    backgroundColor: '#1a1a2e',
    gravity: DEFAULT_GRAVITY,
    maxVelocity: DEFAULT_MAX_VELOCITY,
    jumpStrength: DEFAULT_JUMP_STRENGTH,
    moveSpeed: DEFAULT_MOVE_SPEED,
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
    ],
    coins: [
      { id: 'coin1', position: { x: 140, y: 370 }, size: 10, collected: false },
      { id: 'coin2', position: { x: 290, y: 320 }, size: 10, collected: false },
      { id: 'coin3', position: { x: 440, y: 270 }, size: 10, collected: false },
      { id: 'coin4', position: { x: 590, y: 220 }, size: 10, collected: false },
      { id: 'coin5', position: { x: 740, y: 170 }, size: 10, collected: false },
      { id: 'coin6', position: { x: 890, y: 120 }, size: 10, collected: false },
      { id: 'coin7', position: { x: 1040, y: 70 }, size: 10, collected: false },
      { id: 'coin8', position: { x: 330, y: 420 }, size: 10, collected: false },
      { id: 'coin9', position: { x: 730, y: 370 }, size: 10, collected: false },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 300, y: 420 }, size: { width: 32, height: 32 }, direction: 1, speed: 2, range: { x: 150, y: 0 }, startPosition: { x: 300, y: 420 } },
      { id: 'enemy2', type: 'patrol', position: { x: 700, y: 370 }, size: { width: 32, height: 32 }, direction: -1, speed: 1.5, range: { x: 100, y: 0 }, startPosition: { x: 700, y: 370 } },
      { id: 'enemy3', type: 'static', position: { x: 500, y: 280 }, size: { width: 32, height: 32 }, direction: 0, speed: 0, startPosition: { x: 500, y: 280 } },
    ],
    backgroundColor: '#16213e',
    gravity: DEFAULT_GRAVITY,
    maxVelocity: DEFAULT_MAX_VELOCITY,
    jumpStrength: DEFAULT_JUMP_STRENGTH,
    moveSpeed: DEFAULT_MOVE_SPEED,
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
    ],
    coins: [
      { id: 'coin1', position: { x: 130, y: 470 }, size: 8, collected: false },
      { id: 'coin2', position: { x: 230, y: 420 }, size: 8, collected: false },
      { id: 'coin3', position: { x: 330, y: 370 }, size: 8, collected: false },
      { id: 'coin4', position: { x: 430, y: 320 }, size: 8, collected: false },
      { id: 'coin5', position: { x: 530, y: 270 }, size: 8, collected: false },
      { id: 'coin6', position: { x: 630, y: 220 }, size: 8, collected: false },
      { id: 'coin7', position: { x: 730, y: 170 }, size: 8, collected: false },
      { id: 'coin8', position: { x: 830, y: 120 }, size: 8, collected: false },
      { id: 'coin9', position: { x: 225, y: 520 }, size: 8, collected: false },
    ],
    enemies: [
      { id: 'enemy1', type: 'patrol', position: { x: 200, y: 520 }, size: { width: 28, height: 28 }, direction: 1, speed: 3, range: { x: 200, y: 0 }, startPosition: { x: 200, y: 520 } },
      { id: 'enemy2', type: 'patrol', position: { x: 450, y: 330 }, size: { width: 28, height: 28 }, direction: -1, speed: 2.5, range: { x: 150, y: 0 }, startPosition: { x: 450, y: 330 } },
      { id: 'enemy3', type: 'jump', position: { x: 600, y: 220 }, size: { width: 28, height: 28 }, direction: 1, speed: 2, startPosition: { x: 600, y: 220 } },
      { id: 'enemy4', type: 'static', position: { x: 800, y: 120 }, size: { width: 28, height: 28 }, direction: 0, speed: 0, startPosition: { x: 800, y: 120 } },
    ],
    backgroundColor: '#0f3460',
    gravity: DEFAULT_GRAVITY * 1.2,
    maxVelocity: { x: DEFAULT_MAX_VELOCITY.x * 1.2, y: DEFAULT_MAX_VELOCITY.y * 1.2 },
    jumpStrength: DEFAULT_JUMP_STRENGTH * 1.1,
    moveSpeed: DEFAULT_MOVE_SPEED * 1.1,
  },
]

function getLevel(id: string): Level | undefined {
  return DEFAULT_LEVELS.find((l) => l.id === id)
}

function getNextLevel(currentLevelId: string): Level | undefined {
  const currentIndex = DEFAULT_LEVELS.findIndex((l) => l.id === currentLevelId)
  if (currentIndex === -1 || currentIndex >= DEFAULT_LEVELS.length - 1) return undefined
  return DEFAULT_LEVELS[currentIndex + 1]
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

  constructor(roomId: string, levelId: string = 'level1') {
    this.id = randomUUID()
    this.roomId = roomId
    this.level = getLevel(levelId) || DEFAULT_LEVELS[0]
    this.players = new Map()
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
    }

    this.players.set(userId, player)
    this.broadcast()
  }

  removePlayer(userId: string): void {
    this.players.delete(userId)
    this.broadcast()
  }

  setInput(userId: string, input: { left?: boolean; right?: boolean; jump?: boolean }): void {
    const player = this.players.get(userId)
    if (!player || player.dead || player.finished) return

    // Horizontal movement
    if (input.left) {
      player.velocity.vx = -this.level.moveSpeed
      player.facingRight = false
    } else if (input.right) {
      player.velocity.vx = this.level.moveSpeed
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
      player.velocity.vy = this.level.jumpStrength
      player.onGround = false
      player.jumping = true
    }
  }

  start(): void {
    if (this.players.size === 0) return

    this.startedAt = Date.now()
    this.finished = false
    this.winnerId = null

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
    }

    // Reset coins
    for (const coin of this.level.coins) {
      coin.collected = false
      coin.collectedBy = undefined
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
      player.velocity.vx = Math.max(-this.level.maxVelocity.x, Math.min(this.level.maxVelocity.x, player.velocity.vx))
      player.velocity.vy = Math.max(-this.level.maxVelocity.y, Math.min(this.level.maxVelocity.y, player.velocity.vy))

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
                player.velocity.vy = -12
                player.onGround = false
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
        player.lives--
        if (player.lives <= 0) {
          player.dead = true
        } else {
          // Respawn
          player.position = { ...this.level.startPosition }
          player.velocity = { vx: 0, vy: 0 }
        }
      }

      // Check coin collection
      for (const coin of this.level.coins) {
        if (!coin.collected && getDistance(player.position, coin.position) < COLLECT_RADIUS + coin.size) {
          coin.collected = true
          coin.collectedBy = userId
          player.coins++
        }
      }

      // Check enemy collision
      for (const enemy of this.level.enemies) {
        if (checkAABBCollision(player, enemy)) {
          // Check if player is jumping on enemy (from above)
          if (player.velocity.vy > 0 && player.position.y + player.size.height - oldPosition.y > enemy.position.y) {
            // Player is stomping enemy
            player.velocity.vy = -10 // Small bounce
            // Remove enemy or just kill it temporarily
            // For now, just give a small boost
          } else {
            // Player gets hurt
            player.lives--
            if (player.lives <= 0) {
              player.dead = true
            } else {
              // Knockback
              const direction = player.facingRight ? -1 : 1
              player.velocity.vx = direction * 8
              player.velocity.vy = -6
            }
          }
        }
      }

      // Check exit
      if (checkPointInRect(player.position, { position: this.level.exitPosition, size: { width: 40, height: this.level.height } })) {
        player.finished = true
        player.finishTime = Date.now()
      }
    }

    // Check for winner
    const finishedPlayers = Array.from(this.players.values()).filter(p => p.finished)
    if (finishedPlayers.length > 0 && finishedPlayers.length === this.players.size) {
      this.finished = true
      this.winnerId = finishedPlayers.sort((a, b) => (a.finishTime || Infinity) - (b.finishTime || Infinity))[0]?.id || null
    }

    this.broadcast()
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
      if (enemy.type === 'static') continue

      if (enemy.type === 'patrol' && enemy.range) {
        enemy.position.x += enemy.speed * enemy.direction

        // Check if enemy reached patrol range
        const distance = enemy.position.x - enemy.startPosition.x
        if (Math.abs(distance) > enemy.range.x) {
          enemy.direction = -enemy.direction
          enemy.position.x = enemy.startPosition.x + Math.sign(distance) * enemy.range.x
        }
      }

      if (enemy.type === 'jump') {
        // Simple jump AI - move back and forth and jump occasionally
        enemy.position.x += enemy.speed * enemy.direction

        // Change direction at edges
        const distance = enemy.position.x - enemy.startPosition.x
        if (Math.abs(distance) > 100) {
          enemy.direction = -enemy.direction
        }

        // Occasional jump (simplified)
        if (Math.random() < 0.01) {
          // Would need platform detection for proper jumping
        }
      }
    }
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
      // Reset players
      for (const [userId, player] of this.players) {
        player.position = { ...this.level.startPosition }
        player.velocity = { vx: 0, vy: 0 }
        player.onGround = false
        player.jumping = false
        player.dead = false
        player.finished = false
        player.finishTime = null
      }
      this.startedAt = Date.now()
      this.finished = false
      this.winnerId = null
      this.broadcast()
      return this.level
    }
    return null
  }

  broadcast(): void {
    broadcastInRoom(this.roomId, {
      type: 'platformer',
      payload: {
        gameId: this.id,
        level: {
          id: this.level.id,
          name: this.level.name,
          width: this.level.width,
          height: this.level.height,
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
        })),
        platforms: this.level.platforms.map((p) => ({
          id: p.id,
          x: p.position.x,
          y: p.position.y,
          width: p.size.width,
          height: p.size.height,
          type: p.type,
        })),
        coins: this.level.coins.map((c) => ({
          id: c.id,
          x: c.position.x,
          y: c.position.y,
          size: c.size,
          collected: c.collected,
          collectedBy: c.collectedBy,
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

export function createPlatformerGame(roomId: string, levelId?: string): RoomPlatformerGame {
  const game = new RoomPlatformerGame(roomId, levelId)
  activeGames.set(game.id, game)
  activeGames.set(roomId, game) // Index by roomId too
  return game
}

export function getPlatformerGame(roomId: string): RoomPlatformerGame | undefined {
  return activeGames.get(roomId)
}

export function getOrCreatePlatformerGame(roomId: string, levelId?: string): RoomPlatformerGame {
  let game = activeGames.get(roomId)
  if (!game) {
    game = createPlatformerGame(roomId, levelId)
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

export { RoomPlatformerGame, DEFAULT_LEVELS, getLevel, getNextLevel }
export type { Level, PlayerState, Platform, Coin, Enemy, GameState }
