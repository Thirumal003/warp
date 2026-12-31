// Game sound effects using Web Audio API
// All sounds are generated programmatically to avoid loading audio files

let audioCtx: AudioContext | null = null
let soundEnabled: boolean = true

// Initialize audio context
export function initGameAudio(): void {
  if (audioCtx) return
  
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (AudioContextClass) {
      audioCtx = new AudioContextClass()
    }
  } catch {
    // Audio context creation failed
    audioCtx = null
  }
}

// Enable/disable sound
export function setGameSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled
}

// Check if sound is enabled
export function isGameSoundEnabled(): boolean {
  return soundEnabled && audioCtx !== null
}

// Resume audio context (needed after user interaction)
export async function resumeGameAudio(): Promise<void> {
  if (audioCtx && audioCtx.state === 'suspended') {
    await audioCtx.resume()
  }
}

// Base sound generator
export function playSound(
  frequencies: number[],
  durations: number[],
  volume: number = 0.1,
  waveType: OscillatorType = 'sine'
): void {
  if (!soundEnabled || !audioCtx) return
  
  try {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {})
    }

    const now = audioCtx.currentTime
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()

    osc.type = waveType

    // Set frequencies and durations
    let currentTime = now
    for (let i = 0; i < frequencies.length; i++) {
      osc.frequency.setValueAtTime(frequencies[i], currentTime)
      if (i < frequencies.length - 1) {
        osc.frequency.exponentialRampToValueAtTime(
          frequencies[i + 1],
          currentTime + durations[i]
        )
      }
      currentTime += durations[i]
    }

    // Volume envelope
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(volume, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durations.reduce((a, b) => a + b, 0))

    osc.connect(gain)
    gain.connect(audioCtx.destination)

    osc.start(now)
    osc.stop(now + durations.reduce((a, b) => a + b, 0))
  } catch {
    // Ignore audio errors
  }
}

// Specific sound effects

// Jump sound - ascending pitch
export function playJumpSound(): void {
  playSound(
    [261.63, 329.63, 392.00], // C4, E4, G4
    [0.05, 0.05, 0.05],
    0.08,
    'sine'
  )
}

// Coin collection sound - bright, sparkling
export function playCoinSound(): void {
  playSound(
    [880, 1108.73, 1396.91], // A5, C#6, F6
    [0.03, 0.03, 0.03],
    0.05,
    'sine'
  )
  
  // Add a second harmonics
  setTimeout(() => {
    playSound(
      [1320, 1661.22], // E6, G#6
      [0.02, 0.02],
      0.03,
      'sine'
    )
  }, 20)
}

// Power-up collection sound - magical
export function playPowerUpSound(): void {
  playSound(
    [440, 554.37, 698.46, 880], // A4, C#5, F#5, A5
    [0.04, 0.04, 0.04, 0.04],
    0.07,
    'sine'
  )
}

// Stomp/enemy kill sound - satisfying thud
export function playStompSound(): void {
  playSound(
    [150, 100, 80], // Low frequencies
    [0.03, 0.03, 0.03],
    0.1,
    'sine'
  )
}

// Player death sound - descending pitch
export function playDeathSound(): void {
  playSound(
    [440, 330, 220, 110], // A4, E4, A3, A2
    [0.05, 0.05, 0.05, 0.1],
    0.12,
    'sine'
  )
}

// Level complete sound - victory fanfare
export function playLevelCompleteSound(): void {
  playSound(
    [261.63, 329.63, 392.00, 523.25], // C4, E4, G4, C5
    [0.08, 0.08, 0.08, 0.15],
    0.1,
    'sine'
  )
}

// Game over sound - sad descending
export function playGameOverSound(): void {
  playSound(
    [440, 392, 349.23, 330], // A4, G4, F4, E4
    [0.1, 0.1, 0.1, 0.2],
    0.12,
    'sine'
  )
}

// Bounce sound - springy effect
export function playBounceSound(): void {
  playSound(
    [600, 800],
    [0.02, 0.03],
    0.06,
    'sine'
  )
}

// Checkpoint activated sound
export function playCheckpointSound(): void {
  playSound(
    [523.25, 659.25, 783.99], // C5, E5, G5
    [0.03, 0.03, 0.03],
    0.05,
    'sine'
  )
}

// Invincibility sound - pulsing
export function playInvincibilitySound(): void {
  playSound(
    [660, 880, 1108.73],
    [0.02, 0.02, 0.02],
    0.05,
    'sine'
  )
}

// Speed boost sound
export function playSpeedBoostSound(): void {
  playSound(
    [440, 660],
    [0.02, 0.03],
    0.05,
    'sawtooth'
  )
}

// Jump boost sound
export function playJumpBoostSound(): void {
  playSound(
    [330, 440, 554.37],
    [0.03, 0.03, 0.03],
    0.06,
    'sine'
  )
}

// Coin multiplier sound
export function playCoinMultiplierSound(): void {
  playSound(
    [880, 1108.73, 1396.91],
    [0.02, 0.02, 0.02],
    0.04,
    'sine'
  )
}

// Extra life sound
export function playExtraLifeSound(): void {
  playSound(
    [392, 523.25, 659.25],
    [0.05, 0.05, 0.05],
    0.07,
    'sine'
  )
}

// Initialize on import
initGameAudio()
