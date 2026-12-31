import { randomUUID } from 'node:crypto';
import type { Level, Platform, Coin, Enemy, PowerUp } from './platformer.js';

// Level generation parameters
interface LevelGenParams {
  width: number
  height: number
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | 'master'
  seed?: number
  levelNumber?: number
}

// Theme definitions
interface Theme {
  name: string
  backgroundColor: string
  platformColor: string
  coinColor: string
  powerUpColor: string
  enemyColor: string
  ambientColor: string
}

const THEMES: Theme[] = [
  {
    name: 'forest',
    backgroundColor: '#1a3d2e',
    platformColor: '#4a7d4e',
    coinColor: '#FFD700',
    powerUpColor: '#00ff88',
    enemyColor: '#ff4444',
    ambientColor: '#2a5d3e',
  },
  {
    name: 'desert',
    backgroundColor: '#4a3d2e',
    platformColor: '#8b7d4e',
    coinColor: '#FFD700',
    powerUpColor: '#ff8800',
    enemyColor: '#ff4444',
    ambientColor: '#5a4d3e',
  },
  {
    name: 'ice',
    backgroundColor: '#1a2d3e',
    platformColor: '#4a7d8e',
    coinColor: '#00ffff',
    powerUpColor: '#00ffff',
    enemyColor: '#ff4444',
    ambientColor: '#2a3d4e',
  },
  {
    name: 'volcano',
    backgroundColor: '#3e1a1a',
    platformColor: '#7d4a4a',
    coinColor: '#FFD700',
    powerUpColor: '#ff8800',
    enemyColor: '#ff4444',
    ambientColor: '#4e2a2a',
  },
  {
    name: 'space',
    backgroundColor: '#0a0a1a',
    platformColor: '#4a4a6a',
    coinColor: '#00ffff',
    powerUpColor: '#8800ff',
    enemyColor: '#ff0044',
    ambientColor: '#1a1a2a',
  },
  {
    name: 'candy',
    backgroundColor: '#2a1a3e',
    platformColor: '#8a4a8e',
    coinColor: '#FFD700',
    powerUpColor: '#ff4488',
    enemyColor: '#ff4444',
    ambientColor: '#3a2a4e',
  },
]

// Simple seeded random number generator
class SeededRandom {
  private seed: number

  constructor(seed: number) {
    this.seed = seed
  }

  next(): number {
    this.seed = (this.seed * 16807) % 2147483647
    return (this.seed - 1) / 2147483646
  }

  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min
  }

  choice<T>(array: T[]): T {
    return array[this.nextInt(0, array.length - 1)]
  }
}

// Platform generation helpers
function generatePlatforms(
  rng: SeededRandom,
  width: number,
  height: number,
  difficulty: string
): Platform[] {
  const platforms: Platform[] = []
  const difficultyFactor = getDifficultyFactor(difficulty)
  
  // Ground
  platforms.push({
    id: randomUUID(),
    position: { x: 0, y: height - 20 },
    size: { width, height: 20 },
    type: 'solid',
    startPosition: { x: 0, y: height - 20 },
  })

  // Generate platform rows
  const rows = getRowCount(difficulty)
  const minGap = getMinGap(difficulty)
  const maxGap = getMaxGap(difficulty)

  for (let row = 0; row < rows; row++) {
    const y = height - 100 - (row * 80)
    if (y < 50) break

    // Platforms for this row
    const platformsInRow = rng.nextInt(1, 3 + Math.floor(difficultyFactor * 2))
    
    for (let i = 0; i < platformsInRow; i++) {
      const x = rng.nextInt(50, width - 100)
      const platformWidth = rng.nextInt(60, 120)
      const platformHeight = 20
      
      // Random platform type based on difficulty
      const type = getPlatformType(rng, difficulty)
      
      const platform: Platform = {
        id: randomUUID(),
        position: { x, y },
        size: { width: platformWidth, height: platformHeight },
        type,
        startPosition: { x, y },
      }

      // Add special properties for moving platforms
      if (type === 'moving') {
        platform.speed = rng.nextInt(1, 3) * difficultyFactor
        platform.direction = rng.choice([1, -1])
        platform.range = rng.nextInt(100, 200)
      }

      // Add checkpoint every few rows
      if (row > 0 && row % 3 === 0 && type === 'solid') {
        platform.type = 'checkpoint'
        platform.checkpointId = `cp_${row}`
      }

      platforms.push(platform)
    }
  }

  // Add some bounce platforms
  for (let i = 0; i < Math.floor(difficultyFactor * 2); i++) {
    const platform = rng.choice(platforms.filter(p => p.type === 'solid'))
    if (platform) {
      platform.type = 'bounce'
    }
  }

  return platforms
}

function generateCoins(
  rng: SeededRandom,
  platforms: Platform[],
  width: number,
  height: number,
  difficulty: string
): Coin[] {
  const coins: Coin[] = []
  const difficultyFactor = getDifficultyFactor(difficulty)
  const coinCount = Math.floor(platforms.length * difficultyFactor * 1.5)

  for (let i = 0; i < coinCount; i++) {
    // Place coin on a random platform
    const platform = rng.choice(platforms)
    
    const coin: Coin = {
      id: randomUUID(),
      position: {
        x: platform.position.x + rng.nextInt(10, platform.size.width - 10),
        y: platform.position.y - 30,
      },
      size: rng.nextInt(8, 12),
      collected: false,
      value: rng.nextInt(5, 20),
    }

    coins.push(coin)
  }

  return coins
}

function generatePowerUps(
  rng: SeededRandom,
  platforms: Platform[],
  width: number,
  height: number,
  difficulty: string
): PowerUp[] {
  const powerUps: PowerUp[] = []
  const difficultyFactor = getDifficultyFactor(difficulty)
  const powerUpCount = Math.floor(platforms.length * 0.3 * difficultyFactor)

  const powerUpTypes: PowerUp['type'][] = ['speed', 'jump', 'invincibility', 'coinMultiplier', 'extraLife']
  const powerUpDurations: Record<PowerUp['type'], number> = {
    speed: 10000,
    jump: 10000,
    invincibility: 8000,
    coinMultiplier: 15000,
    extraLife: 0,
  }

  for (let i = 0; i < powerUpCount; i++) {
    const platform = rng.choice(platforms)
    const type = rng.choice(powerUpTypes)

    const powerUp: PowerUp = {
      id: randomUUID(),
      type,
      position: {
        x: platform.position.x + rng.nextInt(10, platform.size.width - 10),
        y: platform.position.y - 30,
      },
      size: 14,
      collected: false,
      duration: powerUpDurations[type],
      value: type === 'speed' ? 1.5 : type === 'jump' ? 1.4 : type === 'coinMultiplier' ? 2 : undefined,
    }

    powerUps.push(powerUp)
  }

  return powerUps
}

function generateEnemies(
  rng: SeededRandom,
  platforms: Platform[],
  width: number,
  height: number,
  difficulty: string
): Enemy[] {
  const enemies: Enemy[] = []
  const difficultyFactor = getDifficultyFactor(difficulty)
  const enemyCount = Math.floor(platforms.length * 0.4 * difficultyFactor)

  const groundPlatform = platforms.find(p => p.position.y === height - 20)
  const solidPlatforms = platforms.filter(p => p.type === 'solid' || p.type === 'bounce')

  for (let i = 0; i < enemyCount; i++) {
    const platform = rng.choice(solidPlatforms.length > 0 ? solidPlatforms : platforms)
    const type = getEnemyType(rng, difficulty)

    const enemy: Enemy = {
      id: randomUUID(),
      type,
      position: {
        x: platform.position.x + rng.nextInt(10, platform.size.width - 10),
        y: platform.position.y - 30,
      },
      size: { width: 28, height: 28 },
      direction: rng.choice([1, -1]),
      speed: rng.nextInt(1, 3) * difficultyFactor,
      startPosition: {
        x: platform.position.x + rng.nextInt(10, platform.size.width - 10),
        y: platform.position.y - 30,
      },
    }

    if (type === 'patrol') {
      enemy.range = { x: rng.nextInt(50, 200), y: 0 }
    } else if (type === 'jump') {
      enemy.jumpCooldown = 0
      enemy.jumpForce = -8
    } else if (type === 'chase') {
      enemy.chaseRange = rng.nextInt(200, 400)
    }

    enemies.push(enemy)
  }

  return enemies
}

// Difficulty helpers
function getDifficultyFactor(difficulty: string): number {
  switch (difficulty) {
    case 'easy': return 0.7
    case 'medium': return 1.0
    case 'hard': return 1.3
    case 'expert': return 1.6
    case 'master': return 2.0
    default: return 1.0
  }
}

function getRowCount(difficulty: string): number {
  switch (difficulty) {
    case 'easy': return 3
    case 'medium': return 5
    case 'hard': return 7
    case 'expert': return 9
    case 'master': return 12
    default: return 5
  }
}

function getMinGap(difficulty: string): number {
  switch (difficulty) {
    case 'easy': return 100
    case 'medium': return 80
    case 'hard': return 60
    case 'expert': return 50
    case 'master': return 40
    default: return 80
  }
}

function getMaxGap(difficulty: string): number {
  switch (difficulty) {
    case 'easy': return 150
    case 'medium': return 120
    case 'hard': return 100
    case 'expert': return 80
    case 'master': return 60
    default: return 120
  }
}

function getPlatformType(rng: SeededRandom, difficulty: string): Platform['type'] {
  const difficultyFactor = getDifficultyFactor(difficulty)
  const roll = rng.next()

  if (roll < 0.65) return 'solid'
  if (roll < 0.75 + difficultyFactor * 0.1) return 'bounce'
  if (roll < 0.85 + difficultyFactor * 0.1) return 'moving'
  if (roll < 0.95 + difficultyFactor * 0.05) return 'disappearing'
  return 'solid'
}

function getEnemyType(rng: SeededRandom, difficulty: string): Enemy['type'] {
  const difficultyFactor = getDifficultyFactor(difficulty)
  const roll = rng.next()

  if (roll < 0.5 - difficultyFactor * 0.1) return 'static'
  if (roll < 0.8 - difficultyFactor * 0.1) return 'patrol'
  if (roll < 0.95 - difficultyFactor * 0.05) return 'jump'
  return 'chase'
}

// Main level generator
export function generateLevel(params: LevelGenParams): Level {
  const seed = params.seed || Math.floor(Date.now() / 1000) + (params.levelNumber || 0)
  const rng = new SeededRandom(seed)
  
  const theme = rng.choice(THEMES)
  const difficultyFactor = getDifficultyFactor(params.difficulty)

  // Generate platforms
  const platforms = generatePlatforms(rng, params.width, params.height, params.difficulty)
  
  // Find ground for start position
  const ground = platforms.find(p => p.position.y === params.height - 20)
  const startX = ground ? ground.position.x + 50 : 50

  // Generate other elements
  const coins = generateCoins(rng, platforms, params.width, params.height, params.difficulty)
  const powerUps = generatePowerUps(rng, platforms, params.width, params.height, params.difficulty)
  const enemies = generateEnemies(rng, platforms, params.width, params.height, params.difficulty)

  // Find a good exit position (top platform)
  const topPlatforms = platforms
    .filter(p => p.position.y < params.height / 2)
    .sort((a, b) => a.position.y - b.position.y)
  
  const exitPlatform = topPlatforms[0] || platforms[platforms.length - 1]
  const exitPosition = {
    x: exitPlatform.position.x + exitPlatform.size.width / 2,
    y: 50,
  }

  const level: Level = {
    id: `generated_${seed}_${params.difficulty}_${params.levelNumber || 1}`,
    name: `Endless ${params.levelNumber || 1}`,
    width: params.width,
    height: params.height,
    startPosition: { x: startX, y: params.height - 60 },
    exitPosition,
    platforms,
    coins,
    enemies,
    powerUps,
    backgroundColor: theme.backgroundColor,
    gravity: 0.8 * (1 + difficultyFactor * 0.1),
    maxVelocity: {
      x: 8 * (1 + difficultyFactor * 0.1),
      y: 15 * (1 + difficultyFactor * 0.1),
    },
    jumpStrength: -12 * (1 + difficultyFactor * 0.05),
    moveSpeed: 6 * (1 + difficultyFactor * 0.1),
    difficulty: params.difficulty,
  }

  return level
}

// Generate endless mode levels
export function generateEndlessLevel(
  levelNumber: number,
  width: number = 1000,
  height: number = 600
): Level {
  // Cycle through difficulties
  const difficulties: string[] = ['easy', 'medium', 'hard', 'expert', 'master']
  const difficultyIndex = Math.floor((levelNumber - 1) / 5) % difficulties.length
  const difficulty = difficulties[difficultyIndex]

  return generateLevel({
    width,
    height,
    difficulty,
    levelNumber,
  })
}

// Generate a sequence of endless levels
export function* endlessLevelGenerator(width: number = 1000, height: number = 600): Generator<Level> {
  let levelNumber = 1
  while (true) {
    yield generateEndlessLevel(levelNumber, width, height)
    levelNumber++
  }
}

// Generate a random level
export function generateRandomLevel(width: number = 1000, height: number = 600): Level {
  const difficulties: string[] = ['easy', 'medium', 'hard', 'expert', 'master']
  const difficulty = difficulties[Math.floor(Math.random() * difficulties.length)]

  return generateLevel({
    width,
    height,
    difficulty,
  })
}

export {
  SeededRandom,
  THEMES,
  getDifficultyFactor,
  getRowCount,
  getMinGap,
  getMaxGap,
  getPlatformType,
  getEnemyType,
}
