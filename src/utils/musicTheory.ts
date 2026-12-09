import { HarpString, PedalPositions, LeverHarpString } from '../types'

const noteOrder = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

const frequencies: { [key: string]: number } = {
  'C0': 16.35, 'C#0': 17.32, 'D0': 18.35, 'D#0': 19.45, 'E0': 20.60, 'F0': 21.83,
  'F#0': 23.12, 'G0': 24.50, 'G#0': 25.96, 'A0': 27.50, 'A#0': 29.14, 'B0': 30.87,
  'C1': 32.70, 'C#1': 34.65, 'D1': 36.71, 'D#1': 38.89, 'E1': 41.20, 'F1': 43.65,
  'F#1': 46.25, 'G1': 49.00, 'G#1': 51.91, 'A1': 55.00, 'A#1': 58.27, 'B1': 61.74,
  'C2': 65.41, 'C#2': 69.30, 'D2': 73.42, 'D#2': 77.78, 'E2': 82.41, 'F2': 87.31,
  'F#2': 92.50, 'G2': 98.00, 'G#2': 103.83, 'A2': 110.00, 'A#2': 116.54, 'B2': 123.47,
  'C3': 130.81, 'C#3': 138.59, 'D3': 146.83, 'D#3': 155.56, 'E3': 164.81, 'F3': 174.61,
  'F#3': 185.00, 'G3': 196.00, 'G#3': 207.65, 'A3': 220.00, 'A#3': 233.08, 'B3': 246.94,
  'C4': 261.63, 'C#4': 277.18, 'D4': 293.66, 'D#4': 311.13, 'E4': 329.63, 'F4': 349.23,
  'F#4': 369.99, 'G4': 392.00, 'G#4': 415.30, 'A4': 440.00, 'A#4': 466.16, 'B4': 493.88,
  'C5': 523.25, 'C#5': 554.37, 'D5': 587.33, 'D#5': 622.25, 'E5': 659.25, 'F5': 698.46,
  'F#5': 739.99, 'G5': 783.99, 'G#5': 830.61, 'A5': 880.00, 'A#5': 932.33, 'B5': 987.77,
  'C6': 1046.50, 'C#6': 1108.73, 'D6': 1174.66, 'D#6': 1244.51, 'E6': 1318.51, 'F6': 1396.91,
  'F#6': 1479.98, 'G6': 1567.98, 'G#6': 1661.22, 'A6': 1760.00, 'A#6': 1864.66, 'B6': 1975.53,
  'C7': 2093.00, 'C#7': 2217.46, 'D7': 2349.32, 'D#7': 2489.02, 'E7': 2637.02, 'F7': 2793.83,
  'F#7': 2959.96, 'G7': 3135.96, 'G#7': 3322.44, 'A7': 3520.00, 'A#7': 3729.31, 'B7': 3951.07,
  'C8': 4186.01
}

export type HarpRange = 'full' | 'upper' | 'middle' | 'lower' | 'compact'

export function generateHarpStrings(range: HarpRange = 'full'): HarpString[] {
  const strings: HarpString[] = []
  
  let startOctave: number
  let endOctave: number
  let endNotes: string[]
  
  switch (range) {
    case 'upper':
      startOctave = 4
      endOctave = 7
      endNotes = ['C', 'D', 'E', 'F', 'G']
      break
    case 'middle':
      startOctave = 2
      endOctave = 5
      endNotes = noteOrder
      break
    case 'lower':
      startOctave = 1
      endOctave = 4
      endNotes = noteOrder
      break
    case 'compact':
      startOctave = 3
      endOctave = 4
      endNotes = noteOrder
      break
    case 'full':
    default:
      startOctave = 1
      endOctave = 7
      endNotes = ['C', 'D', 'E', 'F', 'G']
  }
  
  let position = 0
  
  for (let octave = startOctave; octave <= endOctave; octave++) {
    const notes = octave === endOctave ? endNotes : noteOrder
    
    for (const note of notes) {
      const color = note === 'C' ? 'red' : note === 'F' ? 'navy' : 'neutral'
      const frequency = frequencies[`${note}${octave}`] || 440
      
      strings.push({
        note,
        octave,
        frequency,
        color,
        position
      })
      
      position++
    }
  }
  
  return strings
}

export function applyPedalToNote(note: string, octave: number, pedalPositions: PedalPositions): { note: string, frequency: number } {
  const pedalPosition = pedalPositions[note as keyof PedalPositions]
  if (!pedalPosition) return { note, frequency: frequencies[`${note}${octave}`] || 440 }
  
  let modifiedNote = note
  let frequencyKey = `${note}${octave}`
  
  switch (pedalPosition) {
    case 'flat':
      modifiedNote = note + '♭'
      // Handle special cases and convert to frequency lookup
      if (note === 'C') {
        // C♭ = B
        frequencyKey = `B${octave - 1}`
      } else if (note === 'F') {
        // F♭ = E
        frequencyKey = `E${octave}`
      } else {
        // Convert to sharp equivalent for frequency lookup
        const flatToSharp: { [key: string]: string } = {
          'D': 'C#', 'E': 'D#', 'G': 'F#', 'A': 'G#', 'B': 'A#'
        }
        const sharpNote = flatToSharp[note]
        if (sharpNote) {
          frequencyKey = `${sharpNote}${octave}`
        }
      }
      break
    case 'sharp':
      modifiedNote = note + '♯'
      // Handle special cases
      if (note === 'B') {
        // B♯ = C
        frequencyKey = `C${octave + 1}`
      } else if (note === 'E') {
        // E♯ = F
        frequencyKey = `F${octave}`
      } else {
        frequencyKey = `${note}#${octave}`
      }
      break
    case 'natural':
    default:
      modifiedNote = note
      frequencyKey = `${note}${octave}`
  }
  
  const frequency = frequencies[frequencyKey] || frequencies[`${note}${octave}`] || 440
  
  return { note: modifiedNote, frequency }
}

// Lever Harp Functions

export const LEVER_HARP_STRING_COUNT = 34

/** Which letters are tuned flat with their levers down; the rest are tuned natural. */
export type OpenTuning = Record<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', 'flat' | 'natural'>

const FLAT_FREQUENCY_KEY: Record<string, (octave: number) => string> = {
  C: octave => `B${octave - 1}`,
  D: octave => `C#${octave}`,
  E: octave => `D#${octave}`,
  F: octave => `E${octave}`,
  G: octave => `F#${octave}`,
  A: octave => `G#${octave}`,
  B: octave => `A#${octave}`
}

/**
 * A 34-string lever harp, C2 to A6, tuned as given with every lever down.
 * Each lever raises its one string by a semitone.
 */
export function generateLeverHarpStrings(open: OpenTuning): LeverHarpString[] {
  return Array.from({ length: LEVER_HARP_STRING_COUNT }, (_, index) => {
    const note = noteOrder[index % 7] as keyof OpenTuning
    const octave = 2 + Math.floor(index / 7)
    const isFlat = open[note] === 'flat'
    const baseNote = isFlat ? `${note}b` : note
    const frequencyKey = isFlat ? FLAT_FREQUENCY_KEY[note](octave) : `${note}${octave}`

    return {
      note: baseNote,
      baseNote,
      octave,
      frequency: frequencies[frequencyKey] || 440,
      color: note === 'C' ? 'red' : note === 'F' ? 'navy' : 'neutral',
      position: index,
      leverEngaged: false,
      stringIndex: index
    }
  })
}

/**
 * The note a lever harp string sounds. The name keeps the string's own letter
 * (a raised B is B♯, not C), so `${note}${octave}` always names the right pitch.
 */
export function calculateLeverHarpPitch(string: LeverHarpString): { note: string, frequency: number } {
  if (!string.leverEngaged) {
    return { note: string.baseNote, frequency: string.frequency }
  }
  const note = string.baseNote.endsWith('b') ? string.baseNote.slice(0, -1) : `${string.baseNote}#`
  return { note, frequency: string.frequency * Math.pow(2, 1 / 12) }
}
