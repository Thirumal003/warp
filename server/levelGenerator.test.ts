import { expect, test, describe } from 'vitest'
import {
  generateLevel,
  generateEndlessLevel,
  generateRandomLevel,
  SeededRandom,
  getDifficultyFactor,
} from './levelGenerator.js'

describe('Level Generator', () => {
  test('SeededRandom should produce consistent sequences', () => {
    const rng1 = new SeededRandom(42)
    const rng2 = new SeededRandom(42)

    expect(rng1.next()).toBe(rng2.next())
    expect(rng1.nextInt(1, 10)).toBe(rng2.nextInt(1, 10))
    expect(rng1.choice([1, 2, 3])).toBe(rng2.choice([1, 2, 3]))
  })

  test('SeededRandom choice should work with arrays', () => {
    const rng = new SeededRandom(123)
    const choices = ['a', 'b', 'c', 'd', 'e']
    const selected = rng.choice(choices)
    
    expect(choices).toContain(selected)
  })

  test('getDifficultyFactor should return correct values', () => {
    expect(getDifficultyFactor('easy')).toBe(0.7)
    expect(getDifficultyFactor('medium')).toBe(1.0)
    expect(getDifficultyFactor('hard')).toBe(1.3)
    expect(getDifficultyFactor('expert')).toBe(1.6)
    expect(getDifficultyFactor('master')).toBe(2.0)
  })

  test('generateLevel should create a valid level', () => {
    const level = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'easy',
      seed: 42,
      levelNumber: 1,
    })

    expect(level.id).toBe('generated_42_easy_1')
    expect(level.name).toBe('Endless 1')
    expect(level.width).toBe(1000)
    expect(level.height).toBe(600)
    expect(level.platforms.length).toBeGreaterThan(0)
    expect(level.coins.length).toBeGreaterThan(0)
    expect(level.enemies.length).toBeGreaterThan(0)
    expect(level.powerUps.length).toBeGreaterThan(0)
    expect(level.startPosition).toBeDefined()
    expect(level.exitPosition).toBeDefined()
    expect(level.backgroundColor).toBeDefined()
    expect(level.gravity).toBeDefined()
    expect(level.maxVelocity).toBeDefined()
    expect(level.jumpStrength).toBeDefined()
    expect(level.moveSpeed).toBeDefined()
    expect(level.difficulty).toBe('easy')
  })

  test('generateLevel should create deterministic levels with same seed', () => {
    const level1 = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'medium',
      seed: 123,
      levelNumber: 1,
    })

    const level2 = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'medium',
      seed: 123,
      levelNumber: 1,
    })

    expect(level1.id).toBe(level2.id)
    expect(level1.platforms.length).toBe(level2.platforms.length)
    expect(level1.coins.length).toBe(level2.coins.length)
    expect(level1.enemies.length).toBe(level2.enemies.length)
    expect(level1.powerUps.length).toBe(level2.powerUps.length)
  })

  test('generateLevel with different seeds should create different levels', () => {
    const level1 = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'hard',
      seed: 456,
      levelNumber: 1,
    })

    const level2 = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'hard',
      seed: 789,
      levelNumber: 1,
    })

    expect(level1.id).not.toBe(level2.id)
  })

  test('generateEndlessLevel should create valid levels', () => {
    const level = generateEndlessLevel(1, 1000, 600)

    expect(level.id).toBe('generated_1699148800_easy_1')
    expect(level.name).toBe('Endless 1')
    expect(level.platforms.length).toBeGreaterThan(0)
  })

  test('generateEndlessLevel difficulty should increase with level number', () => {
    const level1 = generateEndlessLevel(1)
    const level5 = generateEndlessLevel(5)
    const level10 = generateEndlessLevel(10)
    const level25 = generateEndlessLevel(25)

    // Level 1 should be easy
    expect(level1.difficulty).toBe('easy')
    // Level 5 should be medium
    expect(level5.difficulty).toBe('medium')
    // Level 10 should be hard
    expect(level10.difficulty).toBe('hard')
    // Level 25 should be master
    expect(level25.difficulty).toBe('master')
  })

  test('generateRandomLevel should create valid level', () => {
    const level = generateRandomLevel(1000, 600)

    expect(level.platforms.length).toBeGreaterThan(0)
    expect(level.coins.length).toBeGreaterThan(0)
    expect(level.enemies.length).toBeGreaterThan(0)
    expect(level.powerUps.length).toBeGreaterThan(0)
  })

  test('generated level should have ground platform', () => {
    const level = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'medium',
      seed: 42,
    })

    const ground = level.platforms.find(p => p.position.y === 600 - 20)
    expect(ground).toBeDefined()
    expect(ground?.size.width).toBe(1000)
  })

  test('generated level should have various platform types', () => {
    const level = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'hard',
      seed: 42,
    })

    const platformTypes = new Set(level.platforms.map(p => p.type))
    expect(platformTypes.size).toBeGreaterThan(1)
    expect(platformTypes.has('solid')).toBe(true)
  })

  test('generated level should have various enemy types', () => {
    const level = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'hard',
      seed: 42,
    })

    const enemyTypes = new Set(level.enemies.map(e => e.type))
    expect(enemyTypes.size).toBeGreaterThan(0)
  })

  test('harder difficulty should have more platforms', () => {
    const easyLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'easy',
      seed: 42,
    })

    const hardLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'hard',
      seed: 42,
    })

    expect(hardLevel.platforms.length).toBeGreaterThan(easyLevel.platforms.length)
  })

  test('harder difficulty should have higher gravity', () => {
    const easyLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'easy',
      seed: 42,
    })

    const masterLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'master',
      seed: 42,
    })

    expect(masterLevel.gravity).toBeGreaterThan(easyLevel.gravity)
  })

  test('harder difficulty should have higher jump strength', () => {
    const easyLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'easy',
      seed: 42,
    })

    const masterLevel = generateLevel({
      width: 1000,
      height: 600,
      difficulty: 'master',
      seed: 42,
    })

    expect(Math.abs(masterLevel.jumpStrength)).toBeGreaterThan(Math.abs(easyLevel.jumpStrength))
  })
})
