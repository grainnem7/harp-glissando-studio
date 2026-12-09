import * as Tone from 'tone'
import sampleManifest from './sampleManifest.json'

export type HarpType = 'celtic' | 'concert'

/** Each harp is recorded at two dynamics: a gentle pluck and a firm one. */
type Layer = 'soft' | 'loud'

interface SampleSet {
  /** MIDI note numbers of the recorded notes, ascending. */
  midis: number[]
  buffers: Map<number, AudioBuffer>
}

interface Voice {
  source: Tone.ToneBufferSource
  startedAt: number
}

export interface PlayOptions {
  /** 0–1. Below LOUD_LAYER_FROM the gentle recording is used, above it the firm one. */
  velocity?: number
  /**
   * Identifies the physical string (e.g. "C4" for the C string, whatever its
   * pedal). Plucking a string again stops its previous sound, while two
   * different strings tuned to the same pitch ring together, as on a real harp.
   */
  stringId?: string
}

const LAYERS: Layer[] = ['loud', 'soft']
const LOUD_LAYER_FROM = 0.65
const MIN_NOTE_INTERVAL = 20 // ms between retriggers of the same string
const MAX_VOICES = 64
const DAMP_TIME = 0.08 // seconds: how quickly a re-plucked or damped string stops

const sampleSets: Record<HarpType, Partial<Record<Layer, SampleSet>>> = { celtic: {}, concert: {} }
const loadPromises: Partial<Record<HarpType, Promise<boolean>>> = {}

let master: Tone.Gain | null = null
let reverb: Tone.Reverb | null = null
let compressor: Tone.Compressor | null = null
let limiter: Tone.Limiter | null = null
let meter: Tone.Meter | null = null
let fallbackSynth: Tone.PolySynth | null = null

const voices = new Map<string, Voice>()
const lastNoteTime = new Map<string, number>()

/** Build the shared output chain once: voices -> master -> reverb -> compressor -> limiter -> out. */
function getOutput(): Tone.Gain {
  if (!master) {
    limiter = new Tone.Limiter(-1).toDestination()
    // Gentle: only tames the build-up of many ringing strings
    compressor = new Tone.Compressor({
      threshold: -16,
      ratio: 3,
      attack: 0.01,
      release: 0.3
    }).connect(limiter)
    // The recordings already carry some room sound, so only a little is added
    reverb = new Tone.Reverb({
      decay: 2.5,
      wet: 0.14,
      preDelay: 0.01
    }).connect(compressor)
    master = new Tone.Gain(0.6).connect(reverb)

    if (import.meta.env.DEV) {
      // Lets automated checks confirm that sound is actually being produced
      meter = new Tone.Meter()
      limiter.connect(meter)
      ;(window as unknown as { __harpLabOutputLevel?: () => number }).__harpLabOutputLevel = () => {
        const level = meter?.getValue()
        return typeof level === 'number' ? level : -Infinity
      }
    }
  }
  return master
}

function getFallbackSynth(): Tone.PolySynth {
  if (!fallbackSynth) {
    fallbackSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle8' },
      envelope: {
        attack: 0.003,
        decay: 1.2,
        sustain: 0.08,
        release: 2.5
      },
      volume: -10
    })
    fallbackSynth.connect(getOutput())
  }
  return fallbackSynth
}

/** Convert display accidentals to the ASCII form Tone.js understands. */
export function normalizeNote(note: string): string {
  return note
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .replace(/\s/g, '')
}

const noteToMidi = (note: string): number => Tone.Frequency(normalizeNote(note)).toMidi()

/** Sample URLs must respect the deploy base path (e.g. GitHub Pages sub-folder). */
function sampleUrl(type: HarpType, layer: Layer, note: string): string {
  return `${import.meta.env.BASE_URL}audio/harp/${type}/${layer}/${note.replace('#', 's')}.mp3`
}

/**
 * MP3 decoders may leave a few milliseconds of silence at the start. Remove it
 * so a note sounds the instant a string is touched.
 */
function trimLeadingSilence(buffer: AudioBuffer): AudioBuffer {
  const searchLength = Math.min(buffer.length, Math.round(buffer.sampleRate * 0.25))
  let peak = 0
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    channels.push(data)
    for (let i = 0; i < searchLength; i++) peak = Math.max(peak, Math.abs(data[i]))
  }
  if (peak === 0) return buffer

  const threshold = peak * 0.02
  let onset = 0
  search: for (let i = 0; i < searchLength; i++) {
    for (const data of channels) {
      if (Math.abs(data[i]) > threshold) {
        onset = i
        break search
      }
    }
  }

  const start = Math.max(0, onset - Math.round(buffer.sampleRate * 0.001))
  if (start < 16) return buffer

  const trimmed = Tone.getContext().createBuffer(buffer.numberOfChannels, buffer.length - start, buffer.sampleRate)
  channels.forEach((data, c) => trimmed.getChannelData(c).set(data.subarray(start)))
  return trimmed
}

async function loadLayer(type: HarpType, layer: Layer): Promise<void> {
  const notes: string[] = sampleManifest[type][layer]
  const entries = await Promise.all(notes.map(async note => {
    const response = await fetch(sampleUrl(type, layer, note))
    if (!response.ok) throw new Error(`${response.status} loading ${type}/${layer}/${note}`)
    const decoded = await Tone.getContext().decodeAudioData(await response.arrayBuffer())
    return [noteToMidi(note), trimLeadingSilence(decoded)] as const
  }))

  const buffers = new Map(entries)
  sampleSets[type][layer] = { midis: [...buffers.keys()].sort((a, b) => a - b), buffers }
}

/**
 * Load the samples for a harp. Safe to call before any user gesture and safe
 * to call repeatedly. Resolves to true once the harp can be played with real
 * samples, or false if they could not be loaded (a synthesized fallback is
 * used instead). The second dynamic layer keeps loading in the background.
 */
export function loadHarp(type: HarpType): Promise<boolean> {
  const existing = loadPromises[type]
  if (existing) return existing

  getOutput()
  const [first, second] = LAYERS
  const promise = loadLayer(type, first)
    .then(() => {
      loadLayer(type, second).catch(error => {
        console.warn(`Could not load the ${second} ${type} harp samples; using the ${first} ones only.`, error)
      })
      return true
    })
    .catch(error => {
      console.warn(`Could not load ${type} harp samples; using synthesized sound instead.`, error)
      // Allow a later retry (e.g. after a network blip)
      delete loadPromises[type]
      return false
    })

  loadPromises[type] = promise
  return promise
}

export function isHarpLoaded(type: HarpType): boolean {
  return LAYERS.some(layer => sampleSets[type][layer])
}

export function isAudioRunning(): boolean {
  return Tone.getContext().state === 'running'
}

/**
 * Resume the audio context. Browsers only allow this from a user gesture
 * (tap, click, key press), so call it from one.
 */
export async function startAudio(): Promise<boolean> {
  if (!isAudioRunning()) {
    await Tone.start()
  }
  return isAudioRunning()
}

/** The recorded note closest to the wanted pitch. */
function nearestSample(set: SampleSet, midi: number): number {
  let best = set.midis[0]
  for (const candidate of set.midis) {
    if (Math.abs(candidate - midi) < Math.abs(best - midi)) best = candidate
  }
  return best
}

function stopVoice(stringId: string, time: number) {
  const voice = voices.get(stringId)
  if (!voice) return
  voices.delete(stringId)
  try {
    voice.source.stop(time)
  } catch {
    /* already stopped */
  }
}

/**
 * Pluck a string, e.g. playHarpNote('concert', 'Eb4'). The note rings until it
 * dies away, the same string is plucked again, or everything is damped.
 */
export function playHarpNote(type: HarpType, note: string, options: PlayOptions = {}): void {
  if (!isAudioRunning()) return

  const velocity = Math.max(0.05, Math.min(1, options.velocity ?? 0.8))
  const noteName = normalizeNote(note)
  const stringId = `${type}-${options.stringId ?? noteName}`

  // Throttle rapid retriggers of the same string to prevent crackling
  const nowMs = performance.now()
  if (nowMs - (lastNoteTime.get(stringId) ?? -Infinity) < MIN_NOTE_INTERVAL) return
  lastNoteTime.set(stringId, nowMs)

  try {
    const preferred: Layer = velocity >= LOUD_LAYER_FROM ? 'loud' : 'soft'
    const set = sampleSets[type][preferred] ?? sampleSets[type][preferred === 'loud' ? 'soft' : 'loud']

    if (!set) {
      getFallbackSynth().triggerAttackRelease(noteName, 2, Tone.immediate(), velocity)
      return
    }

    const midi = noteToMidi(noteName)
    const sampleMidi = nearestSample(set, midi)
    // Sound at once: an instrument must answer the finger, not a scheduler's look-ahead
    const now = Tone.immediate()

    // A string can only sound one note: re-plucking it stops the previous one
    stopVoice(stringId, now)

    // Never let ringing strings pile up without limit
    if (voices.size >= MAX_VOICES) {
      let oldest: string | null = null
      for (const [id, voice] of voices) {
        if (oldest === null || voice.startedAt < voices.get(oldest)!.startedAt) oldest = id
      }
      if (oldest !== null) stopVoice(oldest, now)
    }

    const source = new Tone.ToneBufferSource({
      url: set.buffers.get(sampleMidi),
      playbackRate: Math.pow(2, (midi - sampleMidi) / 12),
      fadeOut: DAMP_TIME,
      curve: 'exponential'
    }).connect(getOutput())

    const voice: Voice = { source, startedAt: now }
    source.onended = () => {
      if (voices.get(stringId) === voice) voices.delete(stringId)
      source.dispose()
    }

    // Each layer is levelled to the same peak, so velocity alone sets the loudness
    const gain = 0.25 + 0.75 * velocity * velocity
    source.start(now, 0, undefined, gain)
    voices.set(stringId, voice)
  } catch (error) {
    console.error('Error playing harp note:', error)
  }
}

/** Damp every ringing string (what a harpist does with flat hands on the strings). */
export function stopAllNotes(): void {
  const now = Tone.immediate()
  Array.from(voices.keys()).forEach(stringId => stopVoice(stringId, now))
  fallbackSynth?.releaseAll()
}
