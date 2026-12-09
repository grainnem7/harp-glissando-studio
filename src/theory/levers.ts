import { LeverHarpString } from '../types'
import { OpenTuning } from '../utils/musicTheory'
import { Accidental, Allowed, Letter, LETTERS, Setting } from './harp'

/**
 * Lever harp tunings and keys.
 *
 * A lever harp is tuned to one key with every lever down; raising a lever
 * sharpens that one string by a semitone. So a string tuned flat can be flat
 * or natural, and a string tuned natural can be natural or sharp. Which keys
 * are reachable therefore depends on how the harp was tuned.
 */

export type { OpenTuning }

export interface LeverTuningPreset {
  id: string
  /** e.g. "E♭ major" */
  name: string
  hint: string
  open: OpenTuning
}

const FLAT_ORDER: Letter[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']
const SHARP_ORDER: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']

export function tuningWithFlats(flats: Letter[]): OpenTuning {
  const open = {} as OpenTuning
  LETTERS.forEach(letter => {
    open[letter] = flats.includes(letter) ? 'flat' : 'natural'
  })
  return open
}

/** The usual tunings, most common first. */
export const LEVER_TUNINGS: LeverTuningPreset[] = [
  { id: 'Eb', name: 'E♭ major', hint: 'The most common tuning', open: tuningWithFlats(['B', 'E', 'A']) },
  { id: 'Ab', name: 'A♭ major', hint: 'One more flat key, one fewer sharp key', open: tuningWithFlats(['B', 'E', 'A', 'D']) },
  { id: 'Bb', name: 'B♭ major', hint: 'Two flats', open: tuningWithFlats(['B', 'E']) },
  { id: 'F', name: 'F major', hint: 'One flat', open: tuningWithFlats(['B']) },
  { id: 'C', name: 'C major', hint: 'No flats: only sharp keys are added', open: tuningWithFlats([]) }
]

export const DEFAULT_TUNING = LEVER_TUNINGS[0]

export const tuningsEqual = (a: OpenTuning, b: OpenTuning): boolean => LETTERS.every(l => a[l] === b[l])

/** The preset a tuning matches, or null for a custom tuning. */
export const matchTuning = (open: OpenTuning): LeverTuningPreset | null =>
  LEVER_TUNINGS.find(preset => tuningsEqual(preset.open, open)) ?? null

/** The accidentals each letter can take on a harp tuned this way. */
export function leverAllowed(open: OpenTuning): Allowed {
  const allowed = {} as Allowed
  LETTERS.forEach(letter => {
    allowed[letter] = open[letter] === 'flat' ? ['flat', 'natural'] : ['natural', 'sharp']
  })
  return allowed
}

/** The accidental a letter has with its lever down or up. */
export const leverAccidental = (open: OpenTuning, letter: Letter, raised: boolean): Accidental =>
  open[letter] === 'flat' ? (raised ? 'natural' : 'flat') : (raised ? 'sharp' : 'natural')

export type LeverState = 'down' | 'up' | 'mixed'

/** Whether the levers for one letter are down, up, or differ between octaves. */
export function letterLeverState(strings: LeverHarpString[], letter: Letter): LeverState {
  const levers = strings.filter(s => s.baseNote[0] === letter).map(s => s.leverEngaged)
  if (levers.every(Boolean)) return 'up'
  if (levers.some(Boolean)) return 'mixed'
  return 'down'
}

/**
 * The setting (one accidental per letter) the harp is in, when every octave of
 * each letter agrees. Null if any letter has some levers up and some down.
 */
export function uniformSetting(strings: LeverHarpString[], open: OpenTuning): Setting | null {
  const setting = {} as Setting
  for (const letter of LETTERS) {
    const state = letterLeverState(strings, letter)
    if (state === 'mixed') return null
    setting[letter] = leverAccidental(open, letter, state === 'up')
  }
  return setting
}

/** The setting with the levers down. */
export const openSetting = (open: OpenTuning): Setting => {
  const setting = {} as Setting
  LETTERS.forEach(letter => {
    setting[letter] = open[letter]
  })
  return setting
}

/** Lever positions for every string that put the harp in a setting (all octaves alike). */
export function leversForSetting(strings: LeverHarpString[], open: OpenTuning, setting: Setting): boolean[] {
  return strings.map(string => {
    const letter = string.baseNote[0] as Letter
    return setting[letter] !== open[letter]
  })
}

/**
 * The lever pattern that keeps every string sounding the same after the harp
 * is retuned, or null if the new tuning cannot reach one of the notes.
 */
export function retuneLevers(levers: boolean[], from: OpenTuning, to: OpenTuning): boolean[] | null {
  const result: boolean[] = []
  for (let i = 0; i < levers.length; i++) {
    const letter = LETTERS[i % 7]
    const sounding = leverAccidental(from, letter, Boolean(levers[i]))
    if (sounding === leverAccidental(to, letter, false)) result.push(false)
    else if (sounding === leverAccidental(to, letter, true)) result.push(true)
    else return null
  }
  return result
}

export interface LeverKey {
  /** Position on the circle of fifths: -3 is three flats, 2 is two sharps. */
  fifths: number
  major: string
  minor: string
  /** The letters whose levers are up in this key. */
  raised: Letter[]
  setting: Setting
}

const MAJOR_KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯']
const MINOR_KEYS = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯']

/** The accidental each letter has in a key signature. */
export function keySignature(fifths: number): Setting {
  const setting = {} as Setting
  LETTERS.forEach(letter => {
    setting[letter] =
      fifths < 0 && FLAT_ORDER.indexOf(letter) < -fifths ? 'flat'
        : fifths > 0 && SHARP_ORDER.indexOf(letter) < fifths ? 'sharp'
          : 'natural'
  })
  return setting
}

/** Every major key (and its relative minor) a harp tuned this way can be set to, flattest first. */
export function availableKeys(open: OpenTuning): LeverKey[] {
  const allowed = leverAllowed(open)
  const keys: LeverKey[] = []
  for (let fifths = -7; fifths <= 7; fifths++) {
    const setting = keySignature(fifths)
    if (!LETTERS.every(letter => allowed[letter].includes(setting[letter]))) continue
    keys.push({
      fifths,
      major: `${MAJOR_KEYS[fifths + 7]} major`,
      minor: `${MINOR_KEYS[fifths + 7]} minor`,
      raised: LETTERS.filter(letter => setting[letter] !== open[letter]),
      setting
    })
  }
  return keys
}

/** The key the harp is currently set to, if any. */
export function currentKey(strings: LeverHarpString[], open: OpenTuning): LeverKey | null {
  const setting = uniformSetting(strings, open)
  if (!setting) return null
  return availableKeys(open).find(key => LETTERS.every(l => key.setting[l] === setting[l])) ?? null
}

// ---------------------------------------------------------------------------
// Changing levers
// ---------------------------------------------------------------------------

export interface LeverChange {
  letter: Letter
  direction: 'up' | 'down'
  /** Octave numbers of the strings to change. */
  octaves: number[]
  /** True when every string of this letter changes. */
  allOctaves: boolean
}

export interface LeverChangeSummary {
  changes: LeverChange[]
  /** Individual levers to flip. */
  flips: number
  difficulty: 'none' | 'easy' | 'moderate' | 'hard'
  advice: string
}

/**
 * What has to be flipped to get from one lever pattern to another. Levers are
 * flipped by hand, one at a time, normally with the left hand, which cannot
 * play while it does so.
 */
export function leverChanges(strings: LeverHarpString[], from: boolean[], to: boolean[]): LeverChangeSummary {
  const changes: LeverChange[] = []
  for (const letter of LETTERS) {
    const ofLetter = strings.filter(s => s.baseNote[0] === letter)
    for (const direction of ['up', 'down'] as const) {
      const changed = ofLetter.filter(s =>
        Boolean(from[s.stringIndex]) !== Boolean(to[s.stringIndex]) && Boolean(to[s.stringIndex]) === (direction === 'up')
      )
      if (changed.length > 0) {
        changes.push({
          letter,
          direction,
          octaves: changed.map(s => s.octave),
          allOctaves: changed.length === ofLetter.length
        })
      }
    }
  }

  const flips = changes.reduce((sum, change) => sum + change.octaves.length, 0)
  if (flips === 0) return { changes, flips, difficulty: 'none', advice: 'No lever changes.' }
  if (flips <= 2) {
    return {
      changes, flips, difficulty: 'easy',
      advice: 'Quick, but the left hand must be free for a moment to reach the levers.'
    }
  }
  if (flips <= 5) {
    return {
      changes, flips, difficulty: 'moderate',
      advice: `${flips} levers, flipped one at a time by hand. Leave the left hand free for a bar or so, or change only the octaves the passage uses.`
    }
  }
  return {
    changes, flips, difficulty: 'hard',
    advice: `${flips} levers, flipped one at a time by hand. Best done between sections or movements. If only some octaves are needed, change just those.`
  }
}
