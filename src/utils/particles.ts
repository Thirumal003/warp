// Particle effects system for the platformer game
// Lightweight, canvas-based particles that work with integrated graphics

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  maxLife: number
  type: 'sparkle' | 'poof' | 'explosion' | 'dust' | 'bubble'
  rotation?: number
  rotationSpeed?: number
  gravity?: number
}

interface ParticleSystemOptions {
  canvas: HTMLCanvasElement
  scale: number
  offsetX: number
  offsetY: number
}

class ParticleSystem {
  private particles: Particle[] = []
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private scale: number = 1
  private offsetX: number = 0
  private offsetY: number = 0
  private enabled: boolean = true
  private maxParticles: number = 100

  constructor() {}

  init(options: ParticleSystemOptions): void {
    this.canvas = options.canvas
    this.ctx = options.canvas.getContext('2d')
    this.scale = options.scale
    this.offsetX = options.offsetX
    this.offsetY = options.offsetY
  }

  updateOptions(options: Partial<ParticleSystemOptions>): void {
    if (options.canvas !== undefined) {
      this.canvas = options.canvas
      this.ctx = options.canvas.getContext('2d')
    }
    if (options.scale !== undefined) this.scale = options.scale
    if (options.offsetX !== undefined) this.offsetX = options.offsetX
    if (options.offsetY !== undefined) this.offsetY = options.offsetY
  }

  enable(): void {
    this.enabled = true
  }

  disable(): void {
    this.enabled = false
  }

  setMaxParticles(max: number): void {
    this.maxParticles = max
  }

  addParticle(particle: Omit<Particle, 'life' | 'maxLife'>): void {
    if (!this.enabled) return
    if (this.particles.length >= this.maxParticles) {
      // Remove oldest particle
      this.particles.shift()
    }

    this.particles.push({
      ...particle,
      life: particle.maxLife || 100,
      maxLife: particle.maxLife || 100,
    })
  }

  addSparkle(x: number, y: number, count: number = 10): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      const speed = 2 + Math.random() * 3
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - Math.random() * 2
      const size = 2 + Math.random() * 3
      const color = `hsl(${(i * 360) / count}, 100%, 70%)`

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'sparkle',
        gravity: 0.1,
      })
    }
  }

  addPoof(x: number, y: number, count: number = 8): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      const speed = 1 + Math.random() * 2
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - Math.random()
      const size = 4 + Math.random() * 4
      const color = '#ffffff'

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'poof',
        gravity: 0.05,
      })
    }
  }

  addExplosion(x: number, y: number, count: number = 15): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 2 + Math.random() * 4
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed
      const size = 3 + Math.random() * 4
      const color = `hsl(${(i * 360) / count}, 100%, 60%)`

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'explosion',
        gravity: 0.2,
      })
    }
  }

  addDust(x: number, y: number, count: number = 5): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 0.5 + Math.random() * 1
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - Math.random() * 0.5
      const size = 1 + Math.random() * 2
      const color = '#aaaaaa'

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'dust',
        gravity: 0.02,
      })
    }
  }

  addBubble(x: number, y: number, count: number = 3): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 1 + Math.random() * 0.5
      const vx = Math.cos(angle) * speed
      const vy = -2 - Math.random() * 1
      const size = 3 + Math.random() * 2
      const color = `hsla(${Math.random() * 60 + 180}, 100%, 70%, 0.7)`

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'bubble',
        gravity: -0.05,
      })
    }
  }

  addCoinSparkle(x: number, y: number, count: number = 8): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      const speed = 3 + Math.random() * 2
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - Math.random() * 3
      const size = 2 + Math.random() * 2
      const color = '#FFD700'

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'sparkle',
        gravity: 0.1,
      })
    }
  }

  addStompEffect(x: number, y: number): void {
    // Main poof
    this.addPoof(x, y, 12)
    
    // Secondary sparkles
    setTimeout(() => {
      this.addSparkle(x, y, 6)
    }, 50)
  }

  addPowerUpEffect(x: number, y: number, type: string): void {
    const colorMap: Record<string, string> = {
      speed: '#3E89FF',
      jump: '#FFD43E',
      invincibility: '#FF3EFA',
      coinMultiplier: '#FF8A3E',
      extraLife: '#65FF3E',
    }
    
    const color = colorMap[type] || '#FF00FF'
    
    // Sparkles in power-up color
    for (let i = 0; i < 15; i++) {
      const angle = (i / 15) * Math.PI * 2
      const speed = 4 + Math.random() * 2
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed
      const size = 2 + Math.random() * 3

      this.addParticle({
        x,
        y,
        vx,
        vy,
        size,
        color,
        type: 'sparkle',
        gravity: 0,
        maxLife: 60,
      })
    }
  }

  update(): void {
    if (!this.enabled || !this.ctx) return

    // Update particles
    const now = Date.now()
    this.particles = this.particles.filter(p => {
      p.life--
      
      // Apply gravity
      if (p.gravity) {
        p.vy += p.gravity
      }
      
      // Apply rotation
      if (p.rotationSpeed) {
        p.rotation = (p.rotation || 0) + p.rotationSpeed
      }
      
      // Update position
      p.x += p.vx
      p.y += p.vy
      
      // Fade out
      const alpha = Math.min(1, p.life / p.maxLife)
      
      return p.life > 0
    })
  }

  render(): void {
    if (!this.enabled || !this.ctx) return

    for (const p of this.particles) {
      const alpha = Math.min(1, p.life / p.maxLife)
      this.ctx.globalAlpha = alpha

      switch (p.type) {
        case 'sparkle':
          this.ctx.fillStyle = p.color
          this.ctx.beginPath()
          this.ctx.arc(
            this.offsetX + p.x * this.scale,
            this.offsetY + p.y * this.scale,
            p.size * this.scale * 0.5,
            0,
            Math.PI * 2
          )
          this.ctx.fill()
          break

        case 'poof':
        case 'explosion':
          this.ctx.fillStyle = p.color
          this.ctx.beginPath()
          this.ctx.arc(
            this.offsetX + p.x * this.scale,
            this.offsetY + p.y * this.scale,
            p.size * this.scale * 0.5,
            0,
            Math.PI * 2
          )
          this.ctx.fill()
          break

        case 'dust':
          this.ctx.fillStyle = p.color
          this.ctx.beginPath()
          this.ctx.arc(
            this.offsetX + p.x * this.scale,
            this.offsetY + p.y * this.scale,
            p.size * this.scale * 0.3,
            0,
            Math.PI * 2
          )
          this.ctx.fill()
          break

        case 'bubble':
          this.ctx.strokeStyle = p.color
          this.ctx.lineWidth = p.size * this.scale * 0.1
          this.ctx.beginPath()
          this.ctx.arc(
            this.offsetX + p.x * this.scale,
            this.offsetY + p.y * this.scale,
            p.size * this.scale * 0.4,
            0,
            Math.PI * 2
          )
          this.ctx.stroke()
          break
      }

      this.ctx.globalAlpha = 1
    }
  }

  clear(): void {
    this.particles = []
  }

  getParticleCount(): number {
    return this.particles.length
  }
}

// Create a singleton particle system
export const particleSystem = new ParticleSystem()

export { ParticleSystem, Particle }
