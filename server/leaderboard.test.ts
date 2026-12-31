import { expect, test, describe, beforeAll, afterAll } from 'vitest'
import {
  initLeaderboard,
  addScore,
  getTopScores,
  getPlayerScores,
  clearLeaderboard,
  getStats,
} from './leaderboard.js'

describe('Leaderboard', () => {
  beforeAll(async () => {
    await initLeaderboard()
  })

  afterAll(async () => {
    await clearLeaderboard()
  })

  test('should add score and retrieve top scores', async () => {
    await addScore('player1', 100, 'level1', 'standard')
    await addScore('player2', 200, 'level1', 'standard')
    await addScore('player3', 150, 'level1', 'standard')

    const topScores = await getTopScores(10)
    
    expect(topScores.length).toBe(3)
    expect(topScores[0].playerName).toBe('player2')
    expect(topScores[0].score).toBe(200)
    expect(topScores[1].playerName).toBe('player3')
    expect(topScores[1].score).toBe(150)
    expect(topScores[2].playerName).toBe('player1')
    expect(topScores[2].score).toBe(100)
  })

  test('should retrieve player scores', async () => {
    await addScore('player1', 50, 'level2', 'standard')
    
    const playerScores = await getPlayerScores('player1')
    
    expect(playerScores.length).toBe(2)
    expect(playerScores.every(s => s.playerName === 'player1')).toBe(true)
  })

  test('should return empty array for non-existent player', async () => {
    const playerScores = await getPlayerScores('nonexistent')
    
    expect(playerScores.length).toBe(0)
  })

  test('should return stats', async () => {
    const stats = await getStats()
    
    expect(stats.totalScores).toBeGreaterThan(0)
    expect(stats.totalPlayers).toBeGreaterThan(0)
  })

  test('should clear leaderboard', async () => {
    await clearLeaderboard()
    
    const topScores = await getTopScores(10)
    expect(topScores.length).toBe(0)
  })
})
