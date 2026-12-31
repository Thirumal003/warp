import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Leaderboard data structure
interface LeaderboardEntry {
  id: string
  userId: string
  userName: string
  score: number
  levelId: string
  levelName: string
  gameMode: string
  time: number // Time in milliseconds
  coins: number
  date: number // Timestamp
  difficulty: string
}

interface LeaderboardData {
  [key: string]: LeaderboardEntry[] // Key: gameMode + levelId, or 'global'
}

const DATA_DIR = path.resolve(__dirname, '../data')
const LEADERBOARD_FILE = path.resolve(DATA_DIR, 'leaderboard.json')

// Ensure data directory exists
try {
  fs.mkdirSync(DATA_DIR, { recursive: true })
} catch {
  // Directory already exists or permission error
}

// In-memory leaderboard cache
let leaderboardCache: LeaderboardData = {}

// Load leaderboard from file
function loadLeaderboard(): LeaderboardData {
  try {
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const data = fs.readFileSync(LEADERBOARD_FILE, 'utf-8')
      return JSON.parse(data) as LeaderboardData
    }
  } catch {
    // File doesn't exist or error reading
  }
  return {}
}

// Save leaderboard to file
function saveLeaderboard(): void {
  try {
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(leaderboardCache, null, 2))
  } catch {
    // Error saving
  }
}

// Initialize cache
function initCache(): void {
  leaderboardCache = loadLeaderboard()
}

// Add or update a leaderboard entry
export function updateLeaderboard(entry: Omit<LeaderboardEntry, 'id' | 'date'>): LeaderboardEntry {
  const now = Date.now()
  const fullEntry: LeaderboardEntry = {
    ...entry,
    id: `${entry.userId}-${now}-${Math.random().toString(36).substring(2, 6)}`,
    date: now,
  }

  // Add to global leaderboard
  if (!leaderboardCache.global) {
    leaderboardCache.global = []
  }
  leaderboardCache.global.push(fullEntry)
  sortAndTrimLeaderboard(leaderboardCache.global)

  // Add to game mode + level leaderboard
  const modeLevelKey = `${entry.gameMode}:${entry.levelId}`
  if (!leaderboardCache[modeLevelKey]) {
    leaderboardCache[modeLevelKey] = []
  }
  leaderboardCache[modeLevelKey].push(fullEntry)
  sortAndTrimLeaderboard(leaderboardCache[modeLevelKey])

  // Save to file
  saveLeaderboard()

  return fullEntry
}

// Sort and trim leaderboard to top 100
function sortAndTrimLeaderboard(entries: LeaderboardEntry[]): void {
  // Sort by score (descending), then by time (ascending for time trial)
  entries.sort((a, b) => {
    // For time trial and coin rush, lower time is better
    if (a.gameMode === 'timeTrial' || a.gameMode === 'coinRush') {
      if (b.score !== a.score) {
        return b.score - a.score
      }
      return a.time - b.time
    }
    // For other modes, higher score is better
    return b.score - a.score
  })

  // Keep only top 100
  if (entries.length > 100) {
    entries.splice(100)
  }
}

// Get leaderboard for a specific category
export function getLeaderboard(category: string): LeaderboardEntry[] {
  if (category === 'global') {
    if (!leaderboardCache.global) {
      leaderboardCache.global = []
    }
    return [...leaderboardCache.global]
  }

  if (!leaderboardCache[category]) {
    leaderboardCache[category] = []
  }
  return [...leaderboardCache[category]]
}

// Get top 10 entries for display
export function getTopLeaderboard(category: string, limit: number = 10): LeaderboardEntry[] {
  const entries = getLeaderboard(category)
  return entries.slice(0, limit)
}

// Get user's rank in a leaderboard
export function getUserRank(category: string, userId: string): number {
  const entries = getLeaderboard(category)
  const index = entries.findIndex(e => e.userId === userId)
  return index >= 0 ? index + 1 : -1
}

// Get user's best entry in a category
export function getUserBest(category: string, userId: string): LeaderboardEntry | null {
  const entries = getLeaderboard(category)
  const userEntries = entries.filter(e => e.userId === userId)
  if (userEntries.length === 0) return null
  
  // Return the best entry (first in sorted list)
  return userEntries[0]
}

// Clear leaderboard for a category
export function clearLeaderboard(category: string): void {
  if (category === 'global') {
    leaderboardCache.global = []
  } else {
    leaderboardCache[category] = []
  }
  saveLeaderboard()
}

// Clear all leaderboards
export function clearAllLeaderboards(): void {
  leaderboardCache = {}
  saveLeaderboard()
}

// Get leaderboard statistics
export function getLeaderboardStats(category: string): {
  totalEntries: number
  highestScore: number
  lowestScore: number
  averageScore: number
} {
  const entries = getLeaderboard(category)
  
  if (entries.length === 0) {
    return {
      totalEntries: 0,
      highestScore: 0,
      lowestScore: 0,
      averageScore: 0,
    }
  }

  const scores = entries.map(e => e.score)
  const highest = Math.max(...scores)
  const lowest = Math.min(...scores)
  const average = scores.reduce((a, b) => a + b, 0) / scores.length

  return {
    totalEntries: entries.length,
    highestScore: highest,
    lowestScore: lowest,
    averageScore: average,
  }
}

// Initialize on import
initCache()

// Periodic save (every 30 seconds)
setInterval(() => {
  saveLeaderboard()
}, 30000)

export {
  LEADERBOARD_FILE,
  leaderboardCache,
}
