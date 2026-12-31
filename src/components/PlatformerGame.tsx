import React, { useEffect, useRef, useState, useCallback } from 'react';

interface Point {
  x: number
  y: number
}

interface Size {
  width: number
  height: number
}

interface PlayerData {
  id: string
  name: string
  color: string
  x: number
  y: number
  vx: number
  vy: number
  width: number
  height: number
  onGround: boolean
  jumping: boolean
  facingRight: boolean
  coins: number
  lives: number
  dead: boolean
  finished: boolean
  finishTime: number | null
  score: number
  invincible: boolean
  powerUpType: string | null
}

interface PlatformData {
  id: string
  x: number
  y: number
  width: number
  height: number
  type: 'solid' | 'bounce' | 'moving' | 'disappearing' | 'checkpoint'
  checkpointId?: string
}

interface CoinData {
  id: string
  x: number
  y: number
  size: number
  collected: boolean
  collectedBy?: string
  value?: number
}

interface PowerUpData {
  id: string
  type: 'speed' | 'jump' | 'invincibility' | 'coinMultiplier' | 'extraLife'
  x: number
  y: number
  size: number
  collected: boolean
  collectedBy?: string
}

interface EnemyData {
  id: string
  type: 'static' | 'patrol' | 'jump' | 'chase'
  x: number
  y: number
  width: number
  height: number
  direction: number
}

interface LevelData {
  id: string
  name: string
  width: number
  height: number
  difficulty: string
  backgroundColor: string
}

interface PlatformerMessage {
  type: 'platformer'
  payload: {
    gameId: string
    gameMode: string
    timeRemaining: number
    level: LevelData
    players: PlayerData[]
    platforms: PlatformData[]
    coins: CoinData[]
    powerUps: PowerUpData[]
    enemies: EnemyData[]
    startedAt: number | null
    finished: boolean
    winnerId: string | null
  }
}

interface PlatformerGameProps {
  roomId: string
  onClose?: () => void
}

const COLORS = ['#FF3E4D', '#FF8A3E', '#FFD43E', '#65FF3E', '#3EFFF0', '#3E89FF', '#A43EFF', '#FF3EFA']

// Power-up colors for visual indication
const POWERUP_COLORS: Record<string, string> = {
  speed: '#3E89FF',
  jump: '#FFD43E',
  invincibility: '#FF3EFA',
  coinMultiplier: '#FF8A3E',
  extraLife: '#65FF3E',
}

// Game mode colors
const MODE_COLORS: Record<string, string> = {
  standard: '#3E89FF',
  timeTrial: '#FFD43E',
  survival: '#65FF3E',
  deathmatch: '#FF3E4D',
  coinRush: '#FF8A3E',
}

const PlatformerGame: React.FC<PlatformerGameProps> = ({ roomId, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [connected, setConnected] = useState(false)
  const [gameData, setGameData] = useState<PlatformerMessage['payload'] | null>(null)
  const [showControls, setShowControls] = useState(true)
  const [selectedLevel, setSelectedLevel] = useState<string>('level1')
  const [selectedMode, setSelectedMode] = useState<string>('standard')
  const wsRef = useRef<WebSocket | null>(null)
  const keysRef = useRef<{ left: boolean; right: boolean; jump: boolean }>({ left: false, right: false, jump: false })
  const userIdRef = useRef<string>(`user-${Math.random().toString(36).substring(2, 9)}`)

  // Connect to WebSocket
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const wsUrl = `${protocol}//${host}?roomId=${encodeURIComponent(roomId)}`

    const ws = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onopen = () => {
      setConnected(true)
      ws.send(JSON.stringify({ type: 'joinRoom', roomId, userId: userIdRef.current }))
      ws.send(JSON.stringify({ type: 'joinPlatformer', roomId, userId: userIdRef.current, name: userIdRef.current, color: COLORS[0] }))
    }

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        if (msg.type === 'platformer') {
          setGameData(msg.payload)
        }
      } catch {
        // Ignore non-platformer messages
      }
    }

    ws.onerror = () => setConnected(false)
    ws.onclose = () => setConnected(false)

    return () => {
      // Send leave message
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'leavePlatformer', roomId, userId: userIdRef.current }))
      }
      ws.close()
    }
  }, [roomId])

  // Handle keyboard input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keysRef.current.left = true
          break
        case 'ArrowRight':
        case 'KeyD':
          keysRef.current.right = true
          break
        case 'ArrowUp':
        case 'KeyW':
        case 'Space':
          keysRef.current.jump = true
          break
        case 'Escape':
          setShowControls(false)
          break
      }
      sendInput()
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keysRef.current.left = false
          break
        case 'ArrowRight':
        case 'KeyD':
          keysRef.current.right = false
          break
        case 'ArrowUp':
        case 'KeyW':
        case 'Space':
          keysRef.current.jump = false
          break
      }
      sendInput()
    }

    const sendInput = () => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'platformerInput',
          roomId,
          userId: userIdRef.current,
          input: { ...keysRef.current }
        }))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  // Animation loop
  useEffect(() => {
    if (!gameData || !canvasRef.current) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrame: number

    const render = () => {
      const width = canvas.width
      const height = canvas.height

      // Clear
      ctx.fillStyle = gameData.level.backgroundColor || '#1a1a2e'
      ctx.fillRect(0, 0, width, height)

      if (!gameData) {
        ctx.fillStyle = '#ffffff'
        ctx.font = '20px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('Loading...', width / 2, height / 2)
        animationFrame = requestAnimationFrame(render)
        return
      }

      // Calculate scale to fit the level in the canvas
      const levelWidth = gameData.level.width
      const levelHeight = gameData.level.height
      const scale = Math.min(width / levelWidth, height / levelHeight)
      const offsetX = (width - levelWidth * scale) / 2
      const offsetY = (height - levelHeight * scale) / 2

      // Draw background gradient
      drawBackground(ctx, gameData.level.backgroundColor, width, height)

      // Draw platforms
      drawPlatforms(ctx, gameData.platforms, scale, offsetX, offsetY)

      // Draw coins
      drawCoins(ctx, gameData.coins, scale, offsetX, offsetY)

      // Draw power-ups
      drawPowerUps(ctx, gameData.powerUps, scale, offsetX, offsetY)

      // Draw enemies
      drawEnemies(ctx, gameData.enemies, scale, offsetX, offsetY)

      // Draw players
      drawPlayers(ctx, gameData.players, scale, offsetX, offsetY)

      // Draw exit
      drawExit(ctx, gameData.level, scale, offsetX, offsetY)

      // Draw UI
      drawUI(ctx, gameData, width, height)

      animationFrame = requestAnimationFrame(render)
    }

    const drawBackground = (ctx: CanvasRenderingContext2D, bgColor: string, w: number, h: number) => {
      // Create a subtle gradient based on the background color
      const lighter = lightenColor(bgColor, 10)
      const darker = darkenColor(bgColor, 10)
      
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, lighter)
      gradient.addColorStop(0.5, bgColor)
      gradient.addColorStop(1, darker)
      
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
    }

    const drawPlatforms = (ctx: CanvasRenderingContext2D, platforms: PlatformData[], scale: number, offsetX: number, offsetY: number) => {
      for (const platform of platforms) {
        ctx.fillStyle = getPlatformColor(platform.type)
        ctx.fillRect(
          offsetX + platform.x * scale,
          offsetY + platform.y * scale,
          platform.width * scale,
          platform.height * scale
        )

        // Draw outline
        ctx.strokeStyle = '#ffffff40'
        ctx.lineWidth = 1
        ctx.strokeRect(
          offsetX + platform.x * scale,
          offsetY + platform.y * scale,
          platform.width * scale,
          platform.height * scale
        )

        // Draw checkpoint indicator
        if (platform.type === 'checkpoint') {
          ctx.fillStyle = '#00ff00'
          ctx.font = `${12 * scale}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(
            '✓',
            offsetX + platform.x * scale + platform.width * scale / 2,
            offsetY + platform.y * scale + platform.height * scale / 2 + 4
          )
        }
      }
    }

    const getPlatformColor = (type: string): string => {
      switch (type) {
        case 'bounce': return '#FFD43E'
        case 'moving': return '#3E89FF'
        case 'disappearing': return '#A43EFF'
        case 'checkpoint': return '#00ff0020'
        default: return '#4a4a6a'
      }
    }

    const drawCoins = (ctx: CanvasRenderingContext2D, coins: CoinData[], scale: number, offsetX: number, offsetY: number) => {
      for (const coin of coins) {
        if (coin.collected) continue

        // Draw coin as a yellow circle with glow
        ctx.fillStyle = '#FFD700'
        ctx.beginPath()
        ctx.arc(
          offsetX + coin.x * scale,
          offsetY + coin.y * scale,
          coin.size * scale * 0.7,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Add shine
        ctx.fillStyle = '#FFFF00'
        ctx.beginPath()
        ctx.arc(
          offsetX + coin.x * scale - coin.size * scale * 0.3,
          offsetY + coin.y * scale - coin.size * scale * 0.3,
          coin.size * scale * 0.2,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw value indicator for special coins
        if (coin.value && coin.value > 10) {
          ctx.fillStyle = '#ffffff'
          ctx.font = `${8 * scale}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(
            `+${coin.value}`,
            offsetX + coin.x * scale,
            offsetY + coin.y * scale - coin.size * scale - 5
          )
        }
      }
    }

    const drawPowerUps = (ctx: CanvasRenderingContext2D, powerUps: PowerUpData[], scale: number, offsetX: number, offsetY: number) => {
      for (const powerUp of powerUps) {
        if (powerUp.collected) continue

        const color = POWERUP_COLORS[powerUp.type] || '#FF00FF'
        
        // Draw pulsing circle
        const pulse = Math.sin(Date.now() / 200) * 0.1 + 0.9
        const radius = powerUp.size * scale * 0.7 * pulse

        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(
          offsetX + powerUp.x * scale,
          offsetY + powerUp.y * scale,
          radius,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw inner glow
        ctx.fillStyle = `${color}80`
        ctx.beginPath()
        ctx.arc(
          offsetX + powerUp.x * scale,
          offsetY + powerUp.y * scale,
          radius * 0.6,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw power-up icon
        const icon = getPowerUpIcon(powerUp.type)
        ctx.fillStyle = '#ffffff'
        ctx.font = `${12 * scale}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(
          icon,
          offsetX + powerUp.x * scale,
          offsetY + powerUp.y * scale
        )
      }
    }

    const getPowerUpIcon = (type: string): string => {
      switch (type) {
        case 'speed': return '⚡'
        case 'jump': return '↑↑'
        case 'invincibility': return '♛'
        case 'coinMultiplier': return '2x'
        case 'extraLife': return '❤️'
        default: return '?'
      }
    }

    const drawEnemies = (ctx: CanvasRenderingContext2D, enemies: EnemyData[], scale: number, offsetX: number, offsetY: number) => {
      for (const enemy of enemies) {
        if (enemy.y < -100) continue // Skip if off-screen

        // Draw enemy body
        ctx.fillStyle = getEnemyColor(enemy.type)
        ctx.fillRect(
          offsetX + enemy.x * scale,
          offsetY + enemy.y * scale,
          enemy.width * scale,
          enemy.height * scale
        )

        // Draw outline
        ctx.strokeStyle = '#ff0000'
        ctx.lineWidth = 1
        ctx.strokeRect(
          offsetX + enemy.x * scale,
          offsetY + enemy.y * scale,
          enemy.width * scale,
          enemy.height * scale
        )

        // Draw eyes for direction
        ctx.fillStyle = '#ffffff'
        const eyeSize = enemy.width * scale * 0.15
        const eyeY = offsetY + enemy.y * scale + enemy.height * scale * 0.3

        // Left eye
        ctx.fillRect(
          offsetX + enemy.x * scale + enemy.width * scale * 0.3,
          eyeY,
          eyeSize,
          eyeSize
        )

        // Right eye
        ctx.fillRect(
          offsetX + enemy.x * scale + enemy.width * scale * 0.6,
          eyeY,
          eyeSize,
          eyeSize
        )

        // Draw type indicator
        const typeIcon = getEnemyIcon(enemy.type)
        ctx.fillStyle = '#ffffff'
        ctx.font = `${10 * scale}px sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(
          typeIcon,
          offsetX + enemy.x * scale + enemy.width * scale / 2,
          offsetY + enemy.y * scale - 5
        )
      }
    }

    const getEnemyColor = (type: string): string => {
      switch (type) {
        case 'static': return '#dc3545'
        case 'patrol': return '#ff6b6b'
        case 'jump': return '#ff4757'
        case 'chase': return '#ff0000'
        default: return '#ff4757'
      }
    }

    const getEnemyIcon = (type: string): string => {
      switch (type) {
        case 'static': return 'S'
        case 'patrol': return 'P'
        case 'jump': return 'J'
        case 'chase': return 'C'
        default: return '?'
      }
    }

    const drawExit = (ctx: CanvasRenderingContext2D, level: LevelData, scale: number, offsetX: number, offsetY: number) => {
      ctx.fillStyle = '#00ff0040'
      ctx.fillRect(
        offsetX + level.exitPosition.x * scale - 20,
        offsetY + 0,
        40,
        level.height * scale
      )

      // Draw finish line
      ctx.strokeStyle = '#00ff00'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(offsetX + level.exitPosition.x * scale, offsetY)
      ctx.lineTo(offsetX + level.exitPosition.x * scale, offsetY + level.height * scale)
      ctx.stroke()

      // Draw flag
      ctx.fillStyle = '#00ff00'
      ctx.fillRect(
        offsetX + level.exitPosition.x * scale - 10,
        offsetY + 10,
        20,
        30
      )
    }

    const drawPlayers = (ctx: CanvasRenderingContext2D, players: PlayerData[], scale: number, offsetX: number, offsetY: number) => {
      for (const player of players) {
        // Skip dead players
        if (player.dead) {
          // Draw ghost for dead player
          ctx.fillStyle = 'rgba(255, 255, 255, 0.3)'
          ctx.beginPath()
          ctx.arc(
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale + player.height * scale * 0.5,
            player.width * scale * 0.6,
            0,
            Math.PI * 2
          )
          ctx.fill()
          continue
        }

        // Draw shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
        ctx.beginPath()
        ctx.arc(
          offsetX + player.x * scale + player.width * scale * 0.5,
          offsetY + player.y * scale + player.height * scale + 4,
          player.width * scale * 0.4,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw player body
        ctx.fillStyle = player.color
        ctx.beginPath()
        ctx.roundRect(
          offsetX + player.x * scale,
          offsetY + player.y * scale,
          player.width * scale,
          player.height * scale,
          8 * scale
        )
        ctx.fill()

        // Draw player head (slightly larger circle)
        ctx.fillStyle = player.color
        ctx.beginPath()
        ctx.arc(
          offsetX + player.x * scale + player.width * scale * 0.5,
          offsetY + player.y * scale + 12 * scale,
          12 * scale,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw eyes
        ctx.fillStyle = '#ffffff'
        const eyeOffset = player.facingRight ? 4 * scale : -4 * scale
        ctx.fillRect(
          offsetX + player.x * scale + player.width * scale * 0.4 + eyeOffset,
          offsetY + player.y * scale + 6 * scale,
          4 * scale,
          4 * scale
        )
        ctx.fillRect(
          offsetX + player.x * scale + player.width * scale * 0.6 + eyeOffset,
          offsetY + player.y * scale + 6 * scale,
          4 * scale,
          4 * scale
        )

        // Draw name tag
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'
        ctx.fillRect(
          offsetX + player.x * scale - 4,
          offsetY + player.y * scale - 20,
          player.name.length * 7 + 8,
          16
        )
        ctx.fillStyle = '#ffffff'
        ctx.font = `${12 * scale}px sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(
          player.name,
          offsetX + player.x * scale + player.width * scale * 0.5,
          offsetY + player.y * scale - 8
        )

        // Draw invincibility indicator
        if (player.invincible) {
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale + player.height * scale * 0.5,
            player.width * scale * 0.8,
            0,
            Math.PI * 2
          )
          ctx.stroke()
        }

        // Draw power-up indicator above player
        if (player.powerUpType) {
          const color = POWERUP_COLORS[player.powerUpType] || '#FF00FF'
          ctx.fillStyle = color
          ctx.font = `${10 * scale}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(
            getPowerUpIcon(player.powerUpType),
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale - 32
          )
        }

        // Draw finished indicator
        if (player.finished) {
          ctx.strokeStyle = '#00ff00'
          ctx.lineWidth = 4
          ctx.beginPath()
          ctx.arc(
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale + player.height * scale * 0.5,
            player.width * scale * 0.8,
            0,
            Math.PI * 2
          )
          ctx.stroke()
        }

        // Draw coins count above player
        if (player.coins > 0) {
          ctx.fillStyle = '#FFD700'
          ctx.font = `${10 * scale}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(
            `x${player.coins}`,
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale - 26
          )
        }

        // Draw lives count
        for (let i = 0; i < player.lives; i++) {
          ctx.fillStyle = '#ff4757'
          ctx.beginPath()
          ctx.arc(
            offsetX + player.x * scale + player.width * scale * 0.3 + i * 10 * scale,
            offsetY + player.y * scale - 14,
            4 * scale,
            0,
            Math.PI * 2
          )
          ctx.fill()
        }

        // Draw score
        if (player.score > 0) {
          ctx.fillStyle = '#ffffff'
          ctx.font = `${8 * scale}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(
            `Score: ${player.score}`,
            offsetX + player.x * scale + player.width * scale * 0.5,
            offsetY + player.y * scale - 42
          )
        }
      }
    }

    const drawUI = (ctx: CanvasRenderingContext2D, data: PlatformerMessage['payload'], w: number, h: number) => {
      // Top bar
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)'
      ctx.fillRect(0, 0, w, 45)

      ctx.fillStyle = '#ffffff'
      ctx.font = '14px sans-serif'
      ctx.textAlign = 'left'

      // Game mode and level info
      if (data.startedAt) {
        const modeName = GAME_MODE_NAMES[data.gameMode] || data.gameMode
        const difficulty = LEVEL_DIFFICULTIES[data.level.difficulty] || data.level.difficulty
        
        ctx.fillText(`Level: ${data.level.name} (${difficulty}) | Mode: ${modeName}`, 20, 28)
        
        // Time remaining for timed modes
        if (data.gameMode === 'timeTrial' || data.gameMode === 'coinRush') {
          const minutes = Math.floor(data.timeRemaining / 60000)
          const seconds = Math.floor((data.timeRemaining % 60000) / 1000)
          ctx.fillText(`Time: ${minutes}:${seconds.toString().padStart(2, '0')}`, 200, 28)
        }
      } else {
        ctx.fillText('Press Start to begin', 20, 28)
      }

      // Player count
      const alivePlayers = data.players.filter(p => !p.dead).length
      ctx.fillText(`Players: ${alivePlayers}/${data.players.length}`, 450, 28)

      // Connection status
      ctx.fillStyle = connected ? '#00ff00' : '#ff0000'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(
        connected ? 'Connected' : 'Disconnected',
        w - 20,
        25
      )

      // Winner announcement
      if (data.finished && data.winnerId) {
        const winner = data.players.find(p => p.id === data.winnerId)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.9)'
        ctx.fillRect(w / 2 - 150, h / 2 - 30, 300, 60)
        ctx.fillStyle = '#00ff00'
        ctx.font = '24px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(
          `${winner?.name || data.winnerId} Wins!`,
          w / 2,
          h / 2 + 5
        )
      }
    }

    render()

    return () => {
      cancelAnimationFrame(animationFrame)
    }
  }, [gameData, connected])

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current
      if (canvas) {
        const minWidth = 600
        const minHeight = 400
        canvas.width = Math.max(minWidth, window.innerWidth * 0.85)
        canvas.height = Math.max(minHeight, window.innerHeight * 0.7)
      }
    }

    handleResize()
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
    }
  }, [])

  const handleStartGame = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'startPlatformer',
        roomId,
        levelId: selectedLevel,
        gameMode: selectedMode
      }))
    }
  }

  const handleSelectLevel = (levelId: string) => {
    setSelectedLevel(levelId)
  }

  const handleSelectMode = (mode: string) => {
    setSelectedMode(mode)
  }

  const handleLevelSelect = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'platformerSelectLevel',
        roomId,
        levelId: selectedLevel
      }))
    }
  }

  const handleModeSelect = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'platformerSetMode',
        roomId,
        gameMode: selectedMode
      }))
    }
  }

  // Available levels and modes
  const levels = [
    { id: 'level1', name: 'Tutorial', difficulty: 'Easy' },
    { id: 'level2', name: 'Adventure', difficulty: 'Medium' },
    { id: 'level3', name: 'Hard Mode', difficulty: 'Hard' },
    { id: 'level4', name: 'Advanced Challenge', difficulty: 'Hard' },
    { id: 'level5', name: 'Expert Gauntlet', difficulty: 'Expert' },
  ]

  const modes = [
    { id: 'standard', name: 'Standard', description: 'Complete all levels' },
    { id: 'timeTrial', name: 'Time Trial', description: 'Fastest to finish wins' },
    { id: 'survival', name: 'Survival', description: 'Last alive wins' },
    { id: 'deathmatch', name: 'Deathmatch', description: 'Kill other players' },
    { id: 'coinRush', name: 'Coin Rush', description: 'Collect the most coins' },
  ]

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.95)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1000,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          onClose()
        }
      }}
    >
      <div
        style={{
          background: '#16213e',
          padding: '20px',
          borderRadius: '10px',
          textAlign: 'center',
          width: '90%',
          maxWidth: '1000px',
        }}
      >
        <h2 style={{ color: '#ffffff', marginBottom: '10px' }}>2D Platformer Game</h2>
        
        {!gameData?.startedAt && showControls && (
          <div
            style={{
              background: '#1a1a2e',
              padding: '15px',
              borderRadius: '8px',
              marginBottom: '15px',
            }}
          >
            <div style={{ marginBottom: '15px' }}>
              <h3 style={{ color: '#ffffff', marginBottom: '10px' }}>Select Level</h3>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                {levels.map((level) => (
                  <button
                    key={level.id}
                    onClick={() => handleSelectLevel(level.id)}
                    style={{
                      padding: '8px 12px',
                      fontSize: '12px',
                      background: selectedLevel === level.id ? '#007bff' : '#333',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '5px',
                      cursor: 'pointer',
                    }}
                  >
                    {level.name} ({level.difficulty})
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '15px' }}>
              <h3 style={{ color: '#ffffff', marginBottom: '10px' }}>Select Game Mode</h3>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                {modes.map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => handleSelectMode(mode.id)}
                    style={{
                      padding: '8px 12px',
                      fontSize: '12px',
                      background: selectedMode === mode.id ? MODE_COLORS[mode.id] || '#007bff' : '#333',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '5px',
                      cursor: 'pointer',
                    }}
                    title={mode.description}
                  >
                    {mode.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div
          style={{
            background: '#1a1a2e',
            padding: '10px',
            borderRadius: '8px',
            marginBottom: '15px',
          }}
        >
          <canvas
            ref={canvasRef}
            style={{
              borderRadius: '4px',
              border: '2px solid #4a4a6a',
            }}
          />
        </div>

        {!gameData?.startedAt && showControls && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
            <button
              onClick={handleStartGame}
              disabled={!connected || !gameData || gameData.players.length < 1}
              style={{
                padding: '12px 24px',
                fontSize: '16px',
                background: '#007bff',
                color: '#fff',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
              }}
            >
              Start Game
            </button>
          </div>
        )}

        {gameData?.startedAt && !gameData.finished && (
          <p style={{ color: '#aaaaaa', fontSize: '14px', marginTop: '10px' }}>
            Use Arrow Keys or WASD to move, Space to jump. Press ESC to hide controls.
          </p>
        )}

        <div style={{ marginTop: '15px', display: 'flex', justifyContent: 'center', gap: '10px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '10px 20px',
              fontSize: '16px',
              background: '#6c757d',
              color: '#fff',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

// Game mode names
const GAME_MODE_NAMES: Record<string, string> = {
  standard: 'Standard',
  timeTrial: 'Time Trial',
  survival: 'Survival',
  deathmatch: 'Deathmatch',
  coinRush: 'Coin Rush',
}

// Level difficulty names
const LEVEL_DIFFICULTIES: Record<string, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
  master: 'Master',
}

// Color utility functions
function lightenColor(color: string, percent: number): string {
  const num = parseInt(color.replace('#', ''), 16)
  const amt = Math.round(2.55 * percent)
  const R = Math.min(255, (num >> 16) + amt)
  const G = Math.min(255, ((num >> 8) & 0x00ff) + amt)
  const B = Math.min(255, (num & 0x0000ff) + amt)
  return `#${(1 << 24 | R << 16 | G << 8 | B).toString(16).slice(1)}`
}

function darkenColor(color: string, percent: number): string {
  const num = parseInt(color.replace('#', ''), 16)
  const amt = Math.round(2.55 * percent)
  const R = Math.max(0, (num >> 16) - amt)
  const G = Math.max(0, ((num >> 8) & 0x00ff) - amt)
  const B = Math.max(0, (num & 0x0000ff) - amt)
  return `#${(1 << 24 | R << 16 | G << 8 | B).toString(16).slice(1)}`
}

// Add roundRect to CanvasRenderingContext2D if not present
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x: number, y: number, width: number, height: number, radius: number) {
    this.beginPath()
    this.moveTo(x + radius, y)
    this.lineTo(x + width - radius, y)
    this.quadraticCurveTo(x + width, y, x + width, y + radius)
    this.lineTo(x + width, y + height - radius)
    this.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
    this.lineTo(x + radius, y + height)
    this.quadraticCurveTo(x, y + height, x, y + height - radius)
    this.lineTo(x, y + radius)
    this.quadraticCurveTo(x, y, x + radius, y)
    this.closePath()
  }
}

export default React.memo(PlatformerGame)
