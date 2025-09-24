import * as Tone from 'tone'

export type HarpType = 'celtic' | 'concert'

// Store sampler instances
let celticHarp: Tone.Sampler | null = null
let concertHarp: Tone.Sampler | null = null
let reverb: Tone.Reverb | null = null
let limiter: Tone.Limiter | null = null
let compressor: Tone.Compressor | null = null

// Track initialization status
let celticInitialized = false
let concertInitialized = false
let audioContextStarted = false

// Performance optimization
const activeNotes = new Set<string>()
const lastNoteTime = new Map<string, number>()
const MIN_NOTE_INTERVAL = 20 // Minimum ms between same note retriggers

// Define sample mappings for each harp type
// These are the key samples we'll use (Tone.Sampler will interpolate between them)
const CELTIC_SAMPLES = {
  // Celtic harp typically has a smaller range (C2 to G6)
  'C2': 'C2.wav',
  'E2': 'E2.wav',
  'G2': 'G2.wav',
  'C3': 'C3.wav',
  'E3': 'E3.wav',
  'G3': 'G3.wav',
  'C4': 'C4.wav',
  'E4': 'E4.wav',
  'G4': 'G4.wav',
  'C5': 'C5.wav',
  'E5': 'E5.wav',
  'G5': 'G5.wav',
  'C6': 'C6.wav',
}

const CONCERT_SAMPLES = {
  // Concert harp has extended range (C1 to G7)
  'C1': 'C1.wav',
  'F1': 'F1.wav',
  'C2': 'C2.wav',
  'F2': 'F2.wav',
  'A2': 'A2.wav',
  'C3': 'C3.wav',
  'E3': 'E3.wav',
  'G3': 'G3.wav',
  'C4': 'C4.wav',
  'E4': 'E4.wav',
  'G4': 'G4.wav',
  'C5': 'C5.wav',
  'E5': 'E5.wav',
  'G5': 'G5.wav',
  'C6': 'C6.wav',
  'E6': 'E6.wav',
  'C7': 'C7.wav',
}

/**
 * Initialize the audio context and effects chain
 */
async function initializeAudioContext() {
  if (audioContextStarted) return

  try {
    // Start with optimized settings
    await Tone.start()
    audioContextStarted = true

    // Set lookahead for stability (latencyHint must be set before context creation)
    Tone.context.lookAhead = 0.1  // Increased lookahead for stability

    // Create limiter to prevent clipping
    limiter = new Tone.Limiter(-1).toDestination()

    // Add compressor to handle dynamic range during fast passages
    compressor = new Tone.Compressor({
      threshold: -12,
      ratio: 4,
      attack: 0.003,
      release: 0.25
    }).connect(limiter)

    // Create hall reverb with reduced settings for clarity
    reverb = new Tone.Reverb({
      decay: 3,        // Reduced for clarity during fast passages
      wet: 0.2,        // Less reverb to prevent muddiness
      preDelay: 0.01   // Small pre-delay
    }).connect(compressor)

    // Generate reverb impulse response
    await reverb.ready

    console.log('Audio context initialized with optimized settings')
  } catch (error) {
    console.error('Failed to initialize audio context:', error)
    throw error
  }
}

/**
 * Initialize a specific harp type
 */
export async function initHarp(type: HarpType): Promise<void> {
  // Ensure audio context is started
  await initializeAudioContext()

  if (type === 'celtic') {
    if (celticInitialized && celticHarp) {
      console.log('Celtic harp already initialized')
      return
    }

    try {
      console.log('Initializing Celtic harp sampler...')

      // Create sampler for Celtic harp with optimized settings
      celticHarp = new Tone.Sampler({
        urls: CELTIC_SAMPLES,
        release: 1,  // Shorter release to prevent overlap
        attack: 0.002,  // Faster attack
        baseUrl: '/audio/harp/celtic/',
        volume: -6,  // Reduce volume to prevent clipping
        onload: () => {
          console.log('Celtic harp samples loaded successfully')
          celticInitialized = true
        },
        onerror: (error) => {
          console.warn('Some Celtic harp samples could not be loaded:', error)
          // Continue anyway - Tone.Sampler can interpolate missing samples
          celticInitialized = true
        }
      })

      if (reverb) {
        celticHarp.connect(reverb)
      }

      // Wait for samples to load with timeout
      await new Promise<void>((resolve, reject) => {
        const checkLoaded = () => {
          if (celticInitialized) {
            resolve()
          } else {
            setTimeout(checkLoaded, 100)
          }
        }

        // Start checking
        checkLoaded()

        // Timeout after 5 seconds
        setTimeout(() => {
          if (!celticInitialized) {
            console.warn('Celtic harp loading timeout - proceeding anyway')
            celticInitialized = true
            resolve()
          }
        }, 5000)
      })

    } catch (error) {
      console.error('Failed to initialize Celtic harp:', error)
      // Create a fallback synth if samples fail
      celticHarp = createFallbackSynth()
      celticInitialized = true
    }
  } else if (type === 'concert') {
    if (concertInitialized && concertHarp) {
      console.log('Concert harp already initialized')
      return
    }

    try {
      console.log('Initializing Concert harp sampler...')

      // Create sampler for Concert harp with optimized settings
      concertHarp = new Tone.Sampler({
        urls: CONCERT_SAMPLES,
        release: 1.5,  // Reduced release to prevent overlap
        attack: 0.002,  // Fast attack
        baseUrl: '/audio/harp/concert/',
        volume: -6,  // Reduce volume to prevent clipping
        onload: () => {
          console.log('Concert harp samples loaded successfully')
          concertInitialized = true
        },
        onerror: (error) => {
          console.warn('Some Concert harp samples could not be loaded:', error)
          // Continue anyway - Tone.Sampler can interpolate missing samples
          concertInitialized = true
        }
      })

      if (reverb) {
        concertHarp.connect(reverb)
      }

      // Wait for samples to load with timeout
      await new Promise<void>((resolve, reject) => {
        const checkLoaded = () => {
          if (concertInitialized) {
            resolve()
          } else {
            setTimeout(checkLoaded, 100)
          }
        }

        // Start checking
        checkLoaded()

        // Timeout after 5 seconds
        setTimeout(() => {
          if (!concertInitialized) {
            console.warn('Concert harp loading timeout - proceeding anyway')
            concertInitialized = true
            resolve()
          }
        }, 5000)
      })

    } catch (error) {
      console.error('Failed to initialize Concert harp:', error)
      // Create a fallback synth if samples fail
      concertHarp = createFallbackSynth()
      concertInitialized = true
    }
  }
}

/**
 * Create a fallback synthesizer if samples can't be loaded
 */
function createFallbackSynth(): Tone.PolySynth {
  console.log('Creating fallback synth')
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: {
      type: 'triangle',
      partialCount: 8
    },
    envelope: {
      attack: 0.003,
      decay: 1.2,
      sustain: 0.08,
      release: 2.5
    },
    volume: -4
  })

  if (reverb) {
    synth.connect(reverb)
  }

  return synth
}

/**
 * Normalize note names (handle enharmonic equivalents)
 */
function normalizeNote(note: string): string {
  // Handle various formats
  let normalized = note
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/\s/g, '')

  // Convert flats to sharps for consistency
  const flatToSharp: { [key: string]: string } = {
    'Db': 'C#',
    'Eb': 'D#',
    'Gb': 'F#',
    'Ab': 'G#',
    'Bb': 'A#',
  }

  // Extract note and octave
  const noteMatch = normalized.match(/^([A-G][b#]?)(\d+)$/)
  if (noteMatch) {
    const [_, noteName, octave] = noteMatch
    const sharpNote = flatToSharp[noteName] || noteName
    return `${sharpNote}${octave}`
  }

  return normalized
}

/**
 * Play a harp note using the appropriate sampler
 */
export function playHarpNote(
  type: HarpType,
  note: string | number,
  duration: number = 2,
  velocity: number = 0.7
): void {
  // Ensure audio is started
  if (!audioContextStarted) {
    console.warn('Audio context not started. Call initHarp() first.')
    return
  }

  // Get the appropriate sampler
  const sampler = type === 'celtic' ? celticHarp : concertHarp

  if (!sampler) {
    console.warn(`${type} harp not initialized. Call initHarp("${type}") first.`)
    return
  }

  try {
    let noteToPlay: string | number = note

    // If note is a string, normalize it
    if (typeof note === 'string') {
      noteToPlay = normalizeNote(note)
    }

    // Check if we're triggering the same note too quickly
    const noteKey = `${type}-${noteToPlay}`
    const now = Date.now()
    const lastTime = lastNoteTime.get(noteKey) || 0

    // Throttle rapid retriggers of the same note
    if (now - lastTime < MIN_NOTE_INTERVAL) {
      return  // Skip this note to prevent crackling
    }

    // Stop previous instance if note is already playing
    if (activeNotes.has(noteKey)) {
      sampler.triggerRelease(noteToPlay)
      activeNotes.delete(noteKey)
    }

    // Adjust velocity based on how many notes are currently playing
    const activeCount = activeNotes.size
    const adjustedVelocity = velocity * Math.max(0.4, 1 - (activeCount * 0.05))

    // Use shorter duration for fast passages
    const adjustedDuration = activeCount > 5 ? duration * 0.5 : duration

    // Trigger the note
    if ('triggerAttackRelease' in sampler) {
      sampler.triggerAttackRelease(noteToPlay, adjustedDuration, Tone.now(), adjustedVelocity)

      // Track active notes
      activeNotes.add(noteKey)
      lastNoteTime.set(noteKey, now)

      // Clean up after note ends
      setTimeout(() => {
        activeNotes.delete(noteKey)
      }, adjustedDuration * 1000)
    } else {
      console.warn('Invalid sampler object')
    }
  } catch (error) {
    console.error('Error playing harp note:', error)
  }
}

/**
 * Play a glissando (series of notes in quick succession)
 */
export function playHarpGlissando(
  type: HarpType,
  notes: Array<{ note: string | number, velocity?: number }>,
  speed: number = 25
): void {
  if (!audioContextStarted) {
    console.warn('Audio context not started. Call initHarp() first.')
    return
  }

  const sampler = type === 'celtic' ? celticHarp : concertHarp

  if (!sampler) {
    console.warn(`${type} harp not initialized. Call initHarp("${type}") first.`)
    return
  }

  // Clear any existing active notes to prevent overlap
  if (activeNotes.size > 0) {
    sampler.releaseAll()
    activeNotes.clear()
  }

  const startTime = Tone.now()
  const noteCount = notes.length

  notes.forEach((noteData, index) => {
    const when = startTime + (index * speed / 1000)

    // Graduated velocity for musical effect
    const position = index / noteCount
    let velocity: number
    if (position < 0.2 || position > 0.8) {
      velocity = 0.3 + Math.random() * 0.1  // Softer at start/end
    } else {
      velocity = 0.4 + Math.random() * 0.15  // Slightly louder in middle
    }

    let noteToPlay: string | number = noteData.note
    if (typeof noteData.note === 'string') {
      noteToPlay = normalizeNote(noteData.note)
    }

    // Schedule the note with very short duration for clean glissando
    if ('triggerAttackRelease' in sampler) {
      sampler.triggerAttackRelease(noteToPlay, '16n', when, velocity)
    }
  })
}

/**
 * Stop all currently playing notes
 */
export function stopAllNotes(): void {
  if (celticHarp && 'releaseAll' in celticHarp) {
    celticHarp.releaseAll()
  }
  if (concertHarp && 'releaseAll' in concertHarp) {
    concertHarp.releaseAll()
  }
}

/**
 * Set reverb parameters
 */
export function setReverbSettings(decay?: number, wet?: number): void {
  if (!reverb) return

  if (decay !== undefined) {
    reverb.decay = Math.max(0.1, Math.min(10, decay))
  }
  if (wet !== undefined) {
    reverb.wet.value = Math.max(0, Math.min(1, wet))
  }
}

/**
 * Cleanup and dispose of resources
 */
export function dispose(): void {
  stopAllNotes()

  if (celticHarp) {
    celticHarp.dispose()
    celticHarp = null
  }
  if (concertHarp) {
    concertHarp.dispose()
    concertHarp = null
  }
  if (reverb) {
    reverb.dispose()
    reverb = null
  }
  if (compressor) {
    compressor.dispose()
    compressor = null
  }
  if (limiter) {
    limiter.dispose()
    limiter = null
  }

  activeNotes.clear()
  lastNoteTime.clear()
  celticInitialized = false
  concertInitialized = false
  audioContextStarted = false
}

/**
 * Get current initialization status
 */
export function getStatus(): {
  celtic: boolean
  concert: boolean
  audioStarted: boolean
} {
  return {
    celtic: celticInitialized,
    concert: concertInitialized,
    audioStarted: audioContextStarted
  }
}