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
}

interface PlatformData {
  id: string
  x: number
  y: number
  width: number
  height: number
  type: 'solid' | 'bounce' | 'moving' | 'disappearing'
}

interface CoinData {
  id: string
  x: number
  y: number
  size: number
  collected: boolean
  collectedBy?: string
}

interface EnemyData {
  id: string
  type: 'static' | 'patrol' | 'jump'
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
  backgroundColor: string
}

interface PlatformerMessage {
  type: 'platformer'
  payload: {
    gameId: string
    level: LevelData
    players: PlayerData[]
    platforms: PlatformData[]
    coins: CoinData[]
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

const PlatformerGame: React.FC<PlatformerGameProps> = ({ roomId, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [connected, setConnected] = useState(false)
  const [gameData, setGameData] = useState<PlatformerMessage['payload'] | null>(null)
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

      // Draw platforms
      drawPlatforms(ctx, gameData.platforms, scale, offsetX, offsetY)

      // Draw coins
      drawCoins(ctx, gameData.coins, scale, offsetX, offsetY)

      // Draw enemies
      drawEnemies(ctx, gameData.enemies, scale, offsetX, offsetY)

      // Draw players
      drawPlayers(ctx, gameData.players, scale, offsetX, offsetY)

      // Draw UI
      drawUI(ctx, gameData, width, height)

      animationFrame = requestAnimationFrame(render)
    }

    const drawPlatforms = (ctx: CanvasRenderingContext2D, platforms: PlatformData[], scale: number, offsetX: number, offsetY: number) => {
      for (const platform of platforms) {
        ctx.fillStyle = platform.type === 'bounce' ? '#FFD43E' : platform.type === 'moving' ? '#3E89FF' : platform.type === 'disappearing' ? '#A43EFF' : '#4a4a6a'
        ctx.fillRect(
          offsetX + platform.x * scale,
          offsetY + platform.y * scale,
          platform.width * scale,
          platform.height * scale
        )

        // Draw outline
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1
        ctx.strokeRect(
          offsetX + platform.x * scale,
          offsetY + platform.y * scale,
          platform.width * scale,
          platform.height * scale
        )
      }
    }

    const drawCoins = (ctx: CanvasRenderingContext2D, coins: CoinData[], scale: number, offsetX: number, offsetY: number) => {
      for (const coin of coins) {
        if (coin.collected) continue

        // Draw coin as a yellow circle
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
      }
    }

    const drawEnemies = (ctx: CanvasRenderingContext2D, enemies: EnemyData[], scale: number, offsetX: number, offsetY: number) => {
      for (const enemy of enemies) {
        // Draw enemy as a red rectangle
        ctx.fillStyle = enemy.type === 'static' ? '#dc3545' : enemy.type === 'patrol' ? '#ff6b6b' : '#ff4757'
        ctx.fillRect(
          offsetX + enemy.x * scale,
          offsetY + enemy.y * scale,
          enemy.width * scale,
          enemy.height * scale
        )

        // Draw eyes for direction
        ctx.fillStyle = '#ffffff'
        const eyeOffset = enemy.width * scale * 0.2
        const eyeSize = enemy.width * scale * 0.1

        // Left eye
        ctx.fillRect(
          offsetX + enemy.x * scale + enemy.width * scale * 0.3,
          offsetY + enemy.y * scale + enemy.height * scale * 0.3,
          eyeSize,
          eyeSize
        )

        // Right eye
        ctx.fillRect(
          offsetX + enemy.x * scale + enemy.width * scale * 0.6,
          offsetY + enemy.y * scale + enemy.height * scale * 0.3,
          eyeSize,
          eyeSize
        )
      }
    }

    const drawPlayers = (ctx: CanvasRenderingContext2D, players: PlayerData[], scale: number, offsetX: number, offsetY: number) => {
      for (const player of players) {
        // Skip dead players
        if (player.dead) continue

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
      }
    }

    const drawUI = (ctx: CanvasRenderingContext2D, data: PlatformerMessage['payload'], w: number, h: number) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'
      ctx.fillRect(0, 0, w, 40)

      ctx.fillStyle = '#ffffff'
      ctx.font = '16px sans-serif'
      ctx.textAlign = 'left'

      if (data.finished) {
        ctx.fillText(
          data.winnerId ? `Winner: ${data.winnerId}` : 'Game finished!',
          20,
          25
        )
      } else if (data.startedAt) {
        ctx.fillText(`Level: ${data.level.name} | Players: ${data.players.length}`, 20, 25)
      } else {
        ctx.fillText('Press Start to begin', 20, 25)
      }

      // Connection status
      ctx.fillStyle = connected ? '#00ff00' : '#ff0000'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(
        connected ? 'Connected' : 'Disconnected',
        w - 20,
        25
      )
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
        canvas.width = Math.max(minWidth, window.innerWidth * 0.8)
        canvas.height = Math.max(minHeight, window.innerHeight * 0.6)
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
      wsRef.current.send(JSON.stringify({ type: 'startPlatformer', roomId }))
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.9)',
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
        }}
      >
        <h2 style={{ color: '#ffffff', marginBottom: '20px' }}>2D Platformer</h2>
        <div
          style={{
            background: '#1a1a2e',
            padding: '10px',
            borderRadius: '8px',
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
        <div style={{ marginTop: '20px' }}>
          <p style={{ color: '#aaaaaa', fontSize: '14px' }}>
            Use Arrow Keys or WASD to move, Space to jump
          </p>
          <button
            onClick={handleStartGame}
            disabled={!connected || !gameData || gameData.players.length < 1}
            style={{
              padding: '10px 20px',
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
              marginLeft: '10px',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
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
