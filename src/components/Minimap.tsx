import React, { useEffect, useRef, useState, useCallback } from 'react';

interface Point {
  x: number
  y: number
}

interface Size {
  width: number
  height: number
}

interface MinimapProps {
  levelWidth: number
  levelHeight: number
  playerPositions: Array<{ x: number; y: number; color: string; id: string }>
  exitPosition: Point
  platforms?: Array<{ x: number; y: number; width: number; height: number; type: string }>
  coins?: Array<{ x: number; y: number; collected: boolean }>
  powerUps?: Array<{ x: number; y: number; type: string; collected: boolean }>
  enemies?: Array<{ x: number; y: number; type: string }>
  width?: number
  height?: number
  backgroundColor?: string
}

const MINIMAP_COLORS = {
  player: '#ffffff',
  exit: '#00ff00',
  platform: '#4a4a6a',
  solid: '#4a4a6a',
  bounce: '#FFD43E',
  moving: '#3E89FF',
  disappearing: '#A43EFF',
  checkpoint: '#00ff00',
  coin: '#FFD700',
  powerUp: '#FF00FF',
  speed: '#3E89FF',
  jump: '#FFD43E',
  invincibility: '#FF3EFA',
  coinMultiplier: '#FF8A3E',
  extraLife: '#65FF3E',
  enemy: '#ff4757',
  static: '#dc3545',
  patrol: '#ff6b6b',
  jumpEnemy: '#ff4757',
  chase: '#ff0000',
}

const Minimap: React.FC<MinimapProps> = ({
  levelWidth,
  levelHeight,
  playerPositions,
  exitPosition,
  platforms = [],
  coins = [],
  powerUps = [],
  enemies = [],
  width = 200,
  height = 150,
  backgroundColor = 'rgba(0, 0, 0, 0.5)',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [scale, setScale] = useState(1)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)

  // Calculate scale and offset
  useEffect(() => {
    if (!canvasRef.current) return

    const canvasWidth = width
    const canvasHeight = height

    const scaleX = canvasWidth / levelWidth
    const scaleY = canvasHeight / levelHeight
    const newScale = Math.min(scaleX, scaleY)

    const newOffsetX = (canvasWidth - levelWidth * newScale) / 2
    const newOffsetY = (canvasHeight - levelHeight * newScale) / 2

    setScale(newScale)
    setOffsetX(newOffsetX)
    setOffsetY(newOffsetY)
  }, [levelWidth, levelHeight, width, height])

  // Animation loop
  useEffect(() => {
    if (!canvasRef.current) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrame: number

    const render = () => {
      const canvasWidth = canvas.width
      const canvasHeight = canvas.height

      // Clear
      ctx.fillStyle = backgroundColor
      ctx.fillRect(0, 0, canvasWidth, canvasHeight)

      // Draw level background
      ctx.strokeStyle = '#444'
      ctx.lineWidth = 1
      ctx.strokeRect(
        offsetX,
        offsetY,
        levelWidth * scale,
        levelHeight * scale
      )

      // Draw platforms
      for (const platform of platforms) {
        const color = MINIMAP_COLORS[platform.type as keyof typeof MINIMAP_COLORS] || MINIMAP_COLORS.platform
        ctx.fillStyle = color
        ctx.fillRect(
          offsetX + platform.x * scale,
          offsetY + platform.y * scale,
          platform.width * scale,
          platform.height * scale
        )
      }

      // Draw coins
      for (const coin of coins) {
        if (coin.collected) continue
        ctx.fillStyle = MINIMAP_COLORS.coin
        ctx.beginPath()
        ctx.arc(
          offsetX + coin.x * scale,
          offsetY + coin.y * scale,
          2 * scale,
          0,
          Math.PI * 2
        )
        ctx.fill()
      }

      // Draw power-ups
      for (const powerUp of powerUps) {
        if (powerUp.collected) continue
        const color = MINIMAP_COLORS[powerUp.type as keyof typeof MINIMAP_COLORS] || MINIMAP_COLORS.powerUp
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(
          offsetX + powerUp.x * scale,
          offsetY + powerUp.y * scale,
          3 * scale,
          0,
          Math.PI * 2
        )
        ctx.fill()
      }

      // Draw enemies
      for (const enemy of enemies) {
        const typeKey = enemy.type === 'jump' ? 'jumpEnemy' : enemy.type
        const color = MINIMAP_COLORS[typeKey as keyof typeof MINIMAP_COLORS] || MINIMAP_COLORS.enemy
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(
          offsetX + enemy.x * scale,
          offsetY + enemy.y * scale,
          3 * scale,
          0,
          Math.PI * 2
        )
        ctx.fill()
      }

      // Draw exit
      ctx.fillStyle = MINIMAP_COLORS.exit
      ctx.beginPath()
      ctx.arc(
        offsetX + exitPosition.x * scale,
        offsetY + exitPosition.y * scale,
        4 * scale,
        0,
        Math.PI * 2
      )
      ctx.fill()

      // Draw players
      for (const player of playerPositions) {
        ctx.fillStyle = player.color
        ctx.beginPath()
        ctx.arc(
          offsetX + player.x * scale,
          offsetY + player.y * scale,
          4 * scale,
          0,
          Math.PI * 2
        )
        ctx.fill()

        // Draw player name initial
        ctx.fillStyle = '#ffffff'
        ctx.font = `${8 * scale}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(
          player.id.substring(0, 1).toUpperCase(),
          offsetX + player.x * scale,
          offsetY + player.y * scale
        )
      }

      animationFrame = requestAnimationFrame(render)
    }

    render()

    return () => {
      cancelAnimationFrame(animationFrame)
    }
  }, [scale, offsetX, offsetY, levelWidth, levelHeight, playerPositions, exitPosition, platforms, coins, powerUps, enemies, width, height, backgroundColor])

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current
      if (canvas) {
        canvas.width = width
        canvas.height = height
      }
    }

    handleResize()
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
    }
  }, [width, height])

  return (
    <div
      style={{
        display: 'inline-block',
        background: 'rgba(0, 0, 0, 0.3)',
        border: '1px solid #4a4a6a',
        borderRadius: '5px',
        overflow: 'hidden',
      }}
    >
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{
          display: 'block',
        }}
      />
    </div>
  )
}

export default React.memo(Minimap)
