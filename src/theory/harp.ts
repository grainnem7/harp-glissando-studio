import { PedalNote, PedalPosition, PedalPositions } from '../types'

/**
 * The harp as a pitch machine.
 *
 * A harp has seven strings per octave, one per letter name. On a pedal harp a
 * pedal sets every string of one letter to flat, natural or sharp; on a lever
 * harp a lever raises a string by a semitone from however it was tuned. Either
 * way a "setting" is one accidental per letter, and everything a composer needs
 * to know (which notes exist, which are doubled, how to reach a chord, how many
 * changes that costs) follows from it.
 */

export type Letter = PedalNote
export type Accidental = PedalPosition
export type Setting = PedalPositions
/** The accidentals each letter can take: all three on a pedal harp, two on a lever harp. */
export type Allowed = Record<Letter, Accidental[]>
export type Foot = 'left' | 'right'

/** Scale order. */
export const LETTERS: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
/** The order the pedals sit in, left to right, and are written in a pedal diagram. */
export const PEDAL_ORDER: Letter[] = ['D', 'C', 'B', 'E', 'F', 'G', 'A']
export const LEFT_FOOT: Letter[] = ['D', 'C', 'B']
export const RIGHT_FOOT: Letter[] = ['E', 'F', 'G', 'A']
export const ACCIDENTALS: Accidental[] = ['flat', 'natural', 'sharp']
export const ACCIDENTAL_SYMBOL: Record<Accidental, string> = { flat: '♭', natural: '♮', sharp: '♯' }

const LETTER_SEMITONE: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SHIFT: Record<Accidental, number> = { flat: -1, natural: 0, sharp: 1 }
const CODE: Record<Accidental, string> = { flat: 'b', natural: 'n', sharp: 's' }
const DEFAULT_SPELLING = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

export const ALL_NATURAL: Setting = {
  D: 'natural', C: 'natural', B: 'natural', E: 'natural', F: 'natural', G: 'natural', A: 'natural'
}

export const PEDAL_ALLOWED: Allowed = {
  C: ACCIDENTALS, D: ACCIDENTALS, E: ACCIDENTALS, F: ACCIDENTALS, G: ACCIDENTALS, A: ACCIDENTALS, B: ACCIDENTALS
}

export const footOf = (letter: Letter): Foot => (LEFT_FOOT.includes(letter) ? 'left' : 'right')

/** Pitch class (0 = C ... 11 = B) a string of this letter sounds at this accidental. */
export const pitchClass = (letter: Letter, accidental: Accidental): number =>
  (LETTER_SEMITONE[letter] + SHIFT[accidental] + 12) % 12

/** "B♭", "F♯", "C" (or "C♮" when showNatural is set). */
export const noteName = (letter: Letter, accidental: Accidental, showNatural = false): string =>
  accidental === 'natural' && !showNatural ? letter : `${letter}${ACCIDENTAL_SYMBOL[accidental]}`

/** The way harpists write a setting in a part: "D♮ C♯ B♭ | E♭ F♯ G♮ A♮". */
export function settingToText(setting: Setting): string {
  const side = (letters: Letter[]) => letters.map(l => noteName(l, setting[l], true)).join(' ')
  return `${side(LEFT_FOOT)} | ${side(RIGHT_FOOT)}`
}

/** Compact 7-character form in pedal order, e.g. "nsbbsnn". Used for storage and links. */
export const settingCode = (setting: Setting): string => PEDAL_ORDER.map(l => CODE[setting[l]]).join('')

export function settingFromCode(code: string): Setting | null {
  if (!/^[bns]{7}$/.test(code)) return null
  const setting = { ...ALL_NATURAL }
  PEDAL_ORDER.forEach((letter, i) => {
    setting[letter] = code[i] === 'b' ? 'flat' : code[i] === 's' ? 'sharp' : 'natural'
  })
  return setting
}

export const settingsEqual = (a: Setting, b: Setting): boolean => LETTERS.every(l => a[l] === b[l])

/** The different pitch classes this setting sounds, ascending. Seven at most; fewer when strings double. */
export function soundingSet(setting: Setting): number[] {
  return [...new Set(LETTERS.map(l => pitchClass(l, setting[l])))].sort((a, b) => a - b)
}

export interface Doubling {
  pitchClass: number
  /** The strings that sound this pitch, e.g. C♭ and B♮. */
  letters: Letter[]
}

/** Pairs of neighbouring strings tuned to the same pitch (enharmonic unisons). */
export function doublings(setting: Setting): Doubling[] {
  const byPitch = new Map<number, Letter[]>()
  LETTERS.forEach(letter => {
    const pc = pitchClass(letter, setting[letter])
    byPitch.set(pc, [...(byPitch.get(pc) ?? []), letter])
  })
  return [...byPitch].filter(([, letters]) => letters.length > 1).map(([pc, letters]) => ({ pitchClass: pc, letters }))
}

/** Strings that currently sound a pitch class. */
export const stringsFor = (pc: number, setting: Setting): Letter[] =>
  LETTERS.filter(l => pitchClass(l, setting[l]) === pc)

/** Every way a pitch class can be produced: e.g. 1 -> C♯ or D♭. */
export function optionsFor(pc: number, allowed: Allowed = PEDAL_ALLOWED): Array<{ letter: Letter; accidental: Accidental }> {
  return LETTERS.flatMap(letter =>
    allowed[letter].filter(acc => pitchClass(letter, acc) === pc).map(accidental => ({ letter, accidental }))
  )
}

/**
 * Name a pitch class the way the current setting spells it (so a string tuned
 * D♭ is called D♭, not C♯), falling back to a conventional spelling.
 */
export function spellPitchClass(pc: number, setting?: Setting): string {
  if (setting) {
    const letters = stringsFor(pc, setting)
    // Two strings giving the note: it is named as the rest of the setting leans, to flats or to sharps (G♭ among flats, not F♯)
    const flats = LETTERS.filter(l => setting[l] === 'flat').length
    const sharps = LETTERS.filter(l => setting[l] === 'sharp').length
    const leaning = flats === sharps ? undefined : letters.find(l => setting[l] === (flats > sharps ? 'flat' : 'sharp'))
    const plain = letters.find(l => setting[l] === 'natural') ?? leaning ?? letters[0]
    if (plain) return noteName(plain, setting[plain])
  }
  return DEFAULT_SPELLING[((pc % 12) + 12) % 12]
}

const settingsCache = new Map<string, Setting[]>()

/** Every setting the instrument can be put in: 3^7 = 2187 for a pedal harp. */
export function enumerateSettings(allowed: Allowed = PEDAL_ALLOWED): Setting[] {
  const key = LETTERS.map(l => allowed[l].map(a => CODE[a]).join('')).join('|')
  const cached = settingsCache.get(key)
  if (cached) return cached

  let settings: Setting[] = [{ ...ALL_NATURAL }]
  for (const letter of LETTERS) {
    settings = settings.flatMap(s => allowed[letter].map(accidental => ({ ...s, [letter]: accidental })))
  }
  settingsCache.set(key, settings)
  return settings
}

// ---------------------------------------------------------------------------
// Changing from one setting to another
// ---------------------------------------------------------------------------

export interface PedalChange {
  letter: Letter
  from: Accidental
  to: Accidental
  foot: Foot
}

/** The pedals that have to move, in pedal order. */
export function pedalChanges(from: Setting, to: Setting): PedalChange[] {
  return PEDAL_ORDER.filter(l => from[l] !== to[l]).map(letter => ({
    letter,
    from: from[letter],
    to: to[letter],
    foot: footOf(letter)
  }))
}

export type Difficulty = 'none' | 'easy' | 'moderate' | 'hard'

export interface ChangeAssessment {
  left: number
  right: number
  /** Foot movements needed one after another: each foot moves one pedal at a time. */
  movements: number
  difficulty: Difficulty
  advice: string
}

/**
 * How demanding a pedal change is. The left foot works D, C and B; the right
 * works E, F, G and A; each foot moves one pedal at a time, though the two feet
 * can move together.
 */
export function assessPedalChange(changes: PedalChange[]): ChangeAssessment {
  const left = changes.filter(c => c.foot === 'left').length
  const right = changes.filter(c => c.foot === 'right').length
  const movements = Math.max(left, right)
  const busiest = left >= right ? 'left' : 'right'

  if (movements === 0) {
    return { left, right, movements, difficulty: 'none', advice: 'No pedal changes.' }
  }
  if (movements === 1) {
    return {
      left, right, movements, difficulty: 'easy',
      advice: left && right
        ? 'One pedal for each foot: they can move at the same moment.'
        : 'A single pedal: quick to change.'
    }
  }
  if (movements === 2) {
    return {
      left, right, movements, difficulty: 'moderate',
      advice: left === right
        ? 'Two pedals for each foot, moved one after the other. Allow about a beat for each at a moderate tempo.'
        : `Two pedals for the ${busiest} foot, moved one after the other. Allow about a beat for each at a moderate tempo.`
    }
  }
  return {
    left, right, movements, difficulty: 'hard',
    advice: `${movements} pedals for ${left === right ? 'each' : `the ${busiest}`} foot, moved one after the other. Give the harpist a rest or a slow bar here, or spread these changes over the bars before.`
  }
}

/** Changes as a harpist would pencil them in: "L: B♭ · R: E♭ A♭". */
export function changesToText(changes: PedalChange[]): string {
  const side = (foot: Foot) => changes.filter(c => c.foot === foot).map(c => noteName(c.letter, c.to, true)).join(' ')
  const left = side('left')
  const right = side('right')
  return [left && `L: ${left}`, right && `R: ${right}`].filter(Boolean).join(' · ')
}

/** Names for the twelve pitch classes when no spelling is implied yet. */
export const ROOT_NAMES = ['C', 'C♯ / D♭', 'D', 'D♯ / E♭', 'E', 'F', 'F♯ / G♭', 'G', 'G♯ / A♭', 'A', 'A♯ / B♭', 'B']

/** How a setting differs from another, in the terms of the instrument. */
export function describeChanges(mode: 'pedal' | 'lever', from: Setting, to: Setting): string {
  const changes = pedalChanges(from, to)
  if (changes.length === 0) return 'Already set'
  if (mode === 'pedal') {
    return `${changes.length} pedal${changes.length === 1 ? '' : 's'}: ${changes.map(c => noteName(c.letter, c.to, true)).join(' ')}`
  }
  // On a lever harp, a higher accidental means the lever is up
  return changes.map(c => `${c.letter} lever ${SHIFT[c.to] > SHIFT[c.from] ? 'up' : 'down'}`).join(', ')
}

// ---------------------------------------------------------------------------
// Scales and chords
// ---------------------------------------------------------------------------

export interface PitchSetType {
  id: string
  name: string
  group: 'Scales' | 'Chords'
  /** Semitones above the root. */
  intervals: number[]
}

export const PITCH_SET_TYPES: PitchSetType[] = [
  { id: 'major', name: 'Major scale', group: 'Scales', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'Natural minor scale', group: 'Scales', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harmonic-minor', name: 'Harmonic minor scale', group: 'Scales', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodic-minor', name: 'Melodic minor scale (ascending)', group: 'Scales', intervals: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'dorian', name: 'Dorian mode', group: 'Scales', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'Phrygian mode', group: 'Scales', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'Lydian mode', group: 'Scales', intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'Mixolydian mode', group: 'Scales', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'whole-tone', name: 'Whole-tone scale', group: 'Scales', intervals: [0, 2, 4, 6, 8, 10] },
  { id: 'major-pentatonic', name: 'Major pentatonic', group: 'Scales', intervals: [0, 2, 4, 7, 9] },
  { id: 'minor-pentatonic', name: 'Minor pentatonic', group: 'Scales', intervals: [0, 3, 5, 7, 10] },
  { id: 'major-triad', name: 'Major triad', group: 'Chords', intervals: [0, 4, 7] },
  { id: 'minor-triad', name: 'Minor triad', group: 'Chords', intervals: [0, 3, 7] },
  { id: 'diminished-triad', name: 'Diminished triad', group: 'Chords', intervals: [0, 3, 6] },
  { id: 'augmented-triad', name: 'Augmented triad', group: 'Chords', intervals: [0, 4, 8] },
  { id: 'sus4', name: 'Suspended 4th', group: 'Chords', intervals: [0, 5, 7] },
  { id: 'major-6', name: 'Major 6th', group: 'Chords', intervals: [0, 4, 7, 9] },
  { id: 'minor-6', name: 'Minor 6th', group: 'Chords', intervals: [0, 3, 7, 9] },
  { id: 'dominant-7', name: 'Dominant 7th', group: 'Chords', intervals: [0, 4, 7, 10] },
  { id: 'major-7', name: 'Major 7th', group: 'Chords', intervals: [0, 4, 7, 11] },
  { id: 'minor-7', name: 'Minor 7th', group: 'Chords', intervals: [0, 3, 7, 10] },
  { id: 'half-diminished-7', name: 'Half-diminished 7th', group: 'Chords', intervals: [0, 3, 6, 10] },
  { id: 'diminished-7', name: 'Diminished 7th', group: 'Chords', intervals: [0, 3, 6, 9] },
  { id: 'dominant-9', name: 'Dominant 9th', group: 'Chords', intervals: [0, 2, 4, 7, 10] },
  { id: 'major-9', name: 'Major 9th', group: 'Chords', intervals: [0, 2, 4, 7, 11] },
  { id: 'minor-9', name: 'Minor 9th', group: 'Chords', intervals: [0, 2, 3, 7, 10] }
]

export const pitchSetType = (id: string): PitchSetType | undefined => PITCH_SET_TYPES.find(t => t.id === id)

/** The pitch classes of a scale or chord built on a root, ascending. */
export const pitchSet = (root: number, type: PitchSetType): number[] =>
  type.intervals.map(i => (root + i) % 12).sort((a, b) => a - b)

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i])

// What a setting is called when it matches exactly. Order matters: the first match wins.
// Modes are left out (they share their notes with a major scale).
const NAMING: Array<{ id: string; label: (root: string, relative: string) => string; relative?: number }> = [
  { id: 'major', label: (r, m) => `${r} major · ${m} minor`, relative: 9 },
  { id: 'harmonic-minor', label: r => `${r} harmonic minor` },
  { id: 'melodic-minor', label: r => `${r} melodic minor` },
  { id: 'whole-tone', label: () => 'Whole-tone scale' },
  { id: 'major-pentatonic', label: (r, m) => `${r} major pentatonic · ${m} minor pentatonic`, relative: 9 },
  { id: 'diminished-7', label: () => 'Diminished 7th chord' },
  { id: 'dominant-9', label: r => `${r} dominant 9th` },
  { id: 'major-9', label: r => `${r} major 9th` },
  { id: 'minor-9', label: r => `${r} minor 9th` },
  { id: 'dominant-7', label: r => `${r} dominant 7th` },
  { id: 'major-7', label: r => `${r} major 7th` },
  { id: 'minor-7', label: (r, m) => `${r} minor 7th · ${m} major 6th`, relative: 3 },
  { id: 'half-diminished-7', label: (r, m) => `${r} half-diminished 7th · ${m} minor 6th`, relative: 3 },
  { id: 'augmented-triad', label: () => 'Augmented triad' },
  { id: 'major-triad', label: r => `${r} major triad` },
  { id: 'minor-triad', label: r => `${r} minor triad` },
  { id: 'diminished-triad', label: r => `${r} diminished triad` },
  { id: 'sus4', label: r => `${r} suspended 4th` }
]

/** A name for what the setting sounds, if it is exactly a common scale or chord. */
export function nameSetting(setting: Setting, asked?: (pitchClass: number) => string | undefined): string | null {
  const sounding = soundingSet(setting)
  for (const entry of NAMING) {
    const type = pitchSetType(entry.id)!
    if (type.intervals.length !== sounding.length) continue
    for (let root = 0; root < 12; root++) {
      if (sameSet(pitchSet(root, type), sounding)) {
        // Named by the string that gives its first note, unless that is one of the long-way-round spellings
        // (B♯, C♭, E♯, F♭) and the scale is not a key that is truly written so
        const called = (pc: number) => {
          // As the composer wrote the note, where they did: a glissando typed on B flat is not named from A sharp
          const written = asked?.(pc)
          if (written) return written
          const spelt = spellPitchClass(pc, setting)
          return entry.id !== 'major' && ['B♯', 'C♭', 'E♯', 'F♭'].includes(spelt) ? DEFAULT_SPELLING[pc] : spelt
        }
        return entry.label(called(root), called((root + (entry.relative ?? 0)) % 12))
      }
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Finding settings
// ---------------------------------------------------------------------------

export interface FoundSetting {
  setting: Setting
  /** Pitch classes the setting sounds that were not asked for. */
  extras: number[]
  /** Pedals (or letters) that differ from the starting setting. */
  moves: number
  /** Foot movements one after another, see assessPedalChange. */
  movements: number
}

/** Strings spelled the "long way round" (B♯, C♭, E♯, F♭): fine, but harder to read. */
const awkwardSpellings = (setting: Setting): number =>
  (setting.B === 'sharp' ? 1 : 0) + (setting.C === 'flat' ? 1 : 0) + (setting.E === 'sharp' ? 1 : 0) + (setting.F === 'flat' ? 1 : 0)

function rank(settings: Setting[], target: Set<number>, from: Setting): FoundSetting[] {
  return settings
    .map(setting => {
      const changes = pedalChanges(from, setting)
      return {
        setting,
        extras: soundingSet(setting).filter(pc => !target.has(pc)),
        moves: changes.length,
        movements: assessPedalChange(changes).movements
      }
    })
    .sort((a, b) =>
      a.extras.length - b.extras.length ||
      a.moves - b.moves ||
      a.movements - b.movements ||
      awkwardSpellings(a.setting) - awkwardSpellings(b.setting) ||
      settingCode(a.setting).localeCompare(settingCode(b.setting))
    )
}

export interface FindOptions {
  allowed?: Allowed
  /** Results needing the fewest changes from this setting come first. */
  from?: Setting
}

/**
 * Settings for a glissando or free playing in a scale or chord.
 *
 * `exact` settings sound those notes and nothing else (strings double up
 * enharmonically where needed), so a glissando gives exactly the harmony.
 * When that is impossible, `near` holds the settings that contain every wanted
 * note with the fewest unwanted ones.
 */
export function findSettings(target: number[], options: FindOptions = {}): { exact: FoundSetting[]; near: FoundSetting[] } {
  const wanted = new Set(target)
  const from = options.from ?? ALL_NATURAL
  const containing = enumerateSettings(options.allowed).filter(setting => {
    const sounding = new Set(soundingSet(setting))
    return target.every(pc => sounding.has(pc))
  })

  const ranked = rank(containing, wanted, from)
  const exact = ranked.filter(r => r.extras.length === 0)
  if (exact.length > 0) return { exact, near: [] }

  const fewest = ranked.length > 0 ? ranked[0].extras.length : 0
  return { exact: [], near: ranked.filter(r => r.extras.length === fewest) }
}

/**
 * Settings in which every one of the given notes is available, fewest changes
 * first. Other notes may sound too: this is for passages, not glissandi.
 */
export function solveForNotes(required: number[], options: FindOptions = {}): FoundSetting[] {
  const from = options.from ?? ALL_NATURAL
  const containing = enumerateSettings(options.allowed).filter(setting => {
    const sounding = new Set(soundingSet(setting))
    return required.every(pc => sounding.has(pc))
  })
  return rank(containing, new Set(required), from).sort((a, b) =>
    a.moves - b.moves ||
    a.movements - b.movements ||
    awkwardSpellings(a.setting) - awkwardSpellings(b.setting) ||
    settingCode(a.setting).localeCompare(settingCode(b.setting))
  )
}

/**
 * The smallest group of the given notes that can never be available together,
 * or null if they all can. Used to explain why a passage needs a change midway.
 */
export function smallestConflict(required: number[], allowed: Allowed = PEDAL_ALLOWED): number[] | null {
  const notes = [...new Set(required)].sort((a, b) => a - b)
  const reachable = enumerateSettings(allowed).map(s => new Set(soundingSet(s)))
  const possible = (subset: number[]) => reachable.some(set => subset.every(pc => set.has(pc)))
  if (possible(notes)) return null

  for (let size = 1; size <= notes.length; size++) {
    const pick = (start: number, chosen: number[]): number[] | null => {
      if (chosen.length === size) return possible(chosen) ? null : chosen
      for (let i = start; i < notes.length; i++) {
        const found = pick(i + 1, [...chosen, notes[i]])
        if (found) return found
      }
      return null
    }
    const conflict = pick(0, [])
    if (conflict) return conflict
  }
  return notes
}

// ---------------------------------------------------------------------------
// Planning the pedals for a whole piece
// ---------------------------------------------------------------------------

export interface PassagePlan {
  /** Pitch classes the passage needs. Empty means "keep this setting as it is". */
  required: number[]
  /** The setting the passage has now; used when nothing is required of it. */
  current: Setting
}

let changeCosts: Uint8Array | null = null

/** What it costs to move between every pair of pedal settings, worked out once. */
function pedalChangeCosts(settings: Setting[]): Uint8Array {
  if (changeCosts) return changeCosts
  const n = settings.length
  const left = LEFT_FOOT.map(l => settings.map(s => ACCIDENTALS.indexOf(s[l])))
  const right = RIGHT_FOOT.map(l => settings.map(s => ACCIDENTALS.indexOf(s[l])))
  const costs = new Uint8Array(n * n)
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      let l = 0
      let r = 0
      for (const foot of left) if (foot[a] !== foot[b]) l++
      for (const foot of right) if (foot[a] !== foot[b]) r++
      // Every pedal moved counts, and pedals queued up on one foot count extra
      const cost = (l + r) * 4 + Math.max(0, Math.max(l, r) - 1) * 3
      costs[a * n + b] = cost
      costs[b * n + a] = cost
    }
  }
  changeCosts = costs
  return costs
}

/**
 * Choose a pedal setting for each passage of a piece so that every passage has
 * the notes it needs and the harpist has as little to do between them as
 * possible. Fewer pedal movements win; among equals, movements shared between
 * the two feet beat several on one foot, and plain spellings beat B♯, C♭, E♯
 * and F♭.
 *
 * Returns null if some passage needs notes that cannot all be available at once.
 */
export function planPedals(passages: PassagePlan[]): Setting[] | null {
  if (passages.length === 0) return []
  const all = enumerateSettings()
  const n = all.length
  const costs = pedalChangeCosts(all)
  const indexOf = new Map(all.map((s, i) => [settingCode(s), i]))
  const sounding = all.map(s => new Set(soundingSet(s)))
  // A slight preference for settings that are easier to read
  const tidy = all.map(s => awkwardSpellings(s) * 0.01 + LETTERS.filter(l => s[l] !== 'natural').length * 0.001)

  const candidates = passages.map(passage =>
    passage.required.length === 0
      ? [indexOf.get(settingCode(passage.current))!]
      : all.map((_, i) => i).filter(i => passage.required.every(pc => sounding[i].has(pc)))
  )
  if (candidates.some(list => list.length === 0)) return null

  // Shortest path through the passages, one setting each
  let best = new Map<number, number>(candidates[0].map(i => [i, tidy[i]]))
  const cameFrom: Array<Map<number, number>> = []
  for (let step = 1; step < passages.length; step++) {
    const next = new Map<number, number>()
    const from = new Map<number, number>()
    for (const b of candidates[step]) {
      let bestCost = Infinity
      let bestPrevious = -1
      for (const [a, costSoFar] of best) {
        const cost = costSoFar + costs[a * n + b]
        if (cost < bestCost) {
          bestCost = cost
          bestPrevious = a
        }
      }
      next.set(b, bestCost + tidy[b])
      from.set(b, bestPrevious)
    }
    best = next
    cameFrom.push(from)
  }

  let last = -1
  let lowest = Infinity
  for (const [i, cost] of best) {
    if (cost < lowest) {
      lowest = cost
      last = i
    }
  }
  const path = [last]
  for (let step = cameFrom.length - 1; step >= 0; step--) {
    path.unshift(cameFrom[step].get(path[0])!)
  }
  return path.map(i => all[i])
}

/** Pedals moved over a whole sequence of settings. */
export function totalPedalMoves(settings: Setting[]): number {
  let total = 0
  for (let i = 1; i < settings.length; i++) total += pedalChanges(settings[i - 1], settings[i]).length
  return total
}
