import {
  ACCIDENTALS,
  Accidental,
  Foot,
  LETTERS,
  Letter,
  Setting,
  footOf,
  noteName,
  settingToText
} from '../theory/harp'
import { ScoreNote, ScorePart, describePosition, describeSpan, inTime, markRepeatedSteps, positionAt, secondsAt, withinTime } from './types'
import { Instrument, Issue, PlayingLimits, checkPlaying, createReport, pitchName, writtenPitch } from './playing'
import { schedule } from './schedule'

export type { Issue, Severity } from './playing'

/**
 * Working out how a written harp part can be pedalled, and what in it a
 * harpist could not play.
 *
 * The pedalling is found by dynamic programming over all 2187 pedal settings
 * at every moment a note starts: each moment allows only the settings that
 * contain its notes, moving a pedal costs one, and playing a note on a
 * different string from the one written (an enharmonic respelling) costs a
 * little more. A change costs more again when the harpist would have no time
 * for it, when the same foot is already busy, or when the string is still
 * sounding. The cheapest path through the piece is the pedalling with the
 * fewest and easiest changes, keeping the composer's spelling unless another
 * saves work. If that pedalling still asks for a change a foot cannot make,
 * the search is run again with that move discouraged, so that an enharmonic
 * way round is taken wherever one exists.
 *
 * From the path come the pedal chart, how long the harpist has for each
 * change, where one foot has too much to do, and which notes are better
 * written enharmonically. The hands are checked against what harpists say
 * composers most often get wrong: more than four notes in a hand, stretches
 * past a tenth, fast repetition of one string, the right hand sent down to
 * the wire strings, and so on.
 *
 * The time a pedal change needs is a rule of thumb: harpists themselves give
 * no agreed figure, so the thresholds are options.
 */

export interface AnalysisOptions extends PlayingLimits {
  /** Seconds a pedal change comfortably takes. Changes with less are called tight. */
  comfortableSeconds: number
  /** Changes with less than this are called too fast. */
  minimumSeconds: number
  /**
   * Seconds one foot needs for each pedal when it has several to move one
   * after another: it has to travel to the next pedal as well as move it.
   */
  footSeconds: number
  /**
   * What a respelled note costs, against 1 for moving a pedal. Above 1, so that
   * an unhurried pedal change is preferred to rewriting a note, and a
   * respelling is used only where it saves two changes or an impossible one.
   */
  respellCost: number
  /**
   * Work out the pedalling for the notes as the composer spelled them, and
   * suggest no enharmonic respellings. A note is still played on another
   * string where its own cannot sound it at all.
   */
  keepSpelling?: boolean
  /**
   * Strings chosen by hand: over each stretch, a note is taken on the string
   * named, and the rest of the pedalling is planned round that.
   */
  pins?: Pin[]
}

/** A note taken on a string of the composer's or the harpist's choosing, from one place in the part up to another. */
export interface Pin {
  /** In quarter notes: from here, up to but not including `to`. */
  from: number
  to: number
  pitchClass: number
  /** The string that is to play it: the note is then that letter, flat, natural or sharp as the pitch needs. */
  letter: Letter
}

export const DEFAULT_OPTIONS: AnalysisOptions = {
  comfortableSeconds: 1,
  minimumSeconds: 0.25,
  footSeconds: 0.5,
  respellCost: 1.25,
  maxSpan: 9,
  maxNotesPerHand: 4,
  repeatSeconds: 0.22
}

/** How quick a harpist is assumed to be with the pedals. */
export const PEDAL_PACES: Array<{ id: string; label: string; hint: string; options: Partial<AnalysisOptions> }> = [
  {
    id: 'cautious', label: 'Student',
    hint: 'For students and amateur players: half a second for a pedal at the very least, 1.5 seconds to be comfortable, and a second for each pedal when one foot has several',
    options: { minimumSeconds: 0.5, comfortableSeconds: 1.5, footSeconds: 1 }
  },
  {
    id: 'standard', label: 'Professional',
    hint: 'For a professional harpist: a quarter of a second for a single pedal at the very least, a second to be comfortable, and half a second for each pedal when one foot has several',
    options: { minimumSeconds: 0.25, comfortableSeconds: 1, footSeconds: 0.5 }
  },
  {
    id: 'quick', label: 'Virtuoso',
    hint: 'For a virtuoso who has practised the passage: 0.15 seconds for a single pedal at the very least, 0.6 to be comfortable, and a third of a second for each pedal when one foot has several',
    options: { minimumSeconds: 0.15, comfortableSeconds: 0.6, footSeconds: 0.35 }
  }
]

export type Verdict = 'fine' | 'tight' | 'too-fast'

export interface PlannedChange {
  letter: Letter
  from: Accidental
  to: Accidental
  foot: Foot
  /** When the new position is first needed, in quarter notes. */
  by: number
  /** The same, in words: "bar 12, beat 3". */
  where: string
  /** When that string was last played before the change, or null if never. */
  after: number | null
  /** Seconds between the two, or null when there is all the time in the world. */
  seconds: number | null
  verdict: Verdict
  /** True when this foot has more to do than it has time for around here. */
  crowded: boolean
  /** True when a note on these strings is written to last beyond the change. */
  ringing: boolean
  /**
   * True when the change lies in a stretch that is reported once, as a whole,
   * as something no harpist could play (a fast chromatic run): nothing is
   * said about it singly, and a list of changes can fold it away.
   */
  inRun?: boolean
  /** True when it is one of three or more hurried changes for one foot in quick succession: possible singly, not as a run. */
  hurriedRun?: boolean
  /** True when the pedal would have to move while a glissando is passing over the strings. */
  duringGliss?: boolean
  /** True when the time is counted from the end of a glissando, which plays every string. */
  afterGliss?: boolean
  /**
   * Seconds between the last note on these strings stopping, as it is written,
   * and the new position being needed: the time the pedal can move in silence.
   * Nothing or less when the note is written to sound on past the change. A
   * note whose own string is plucked again for the new note is not counted:
   * the finger stops it in any case.
   */
  silence?: number | null
  /** True when that silence is shorter than the least time a change needs: the note has to be cut short or damped. */
  cutShort?: boolean
  /** The note in question, as written ("F3"): the one to cut short, or the one still sounding. */
  held?: string
}

export interface ChartStep {
  /** Position in quarter notes. */
  at: number
  label: string
  setting: Setting
  changes: PlannedChange[]
  /**
   * What the bar is called (its printed number, with its place in the part
   * where the number is missing or used twice), and which time through it when
   * it is repeated.
   */
  bar?: string
  pass?: number
  /** True when this only does again what was done here on an earlier time through. */
  again?: boolean
}

export interface Respelling {
  at: number
  where: string
  written: string
  playAs: string
  /** The same two names with their octaves, to say which note is meant: "F4", "E♯4". */
  writtenNote: string
  playAsNote: string
  /**
   * True when the name it was "written" with was only assumed (a MIDI file
   * spells nothing): there is nothing to rewrite, only a string to play it on.
   */
  assumed?: boolean
  /** Index of the note in the part, and the string that should be written for it. */
  note: number
  letter: Letter
  accidental: Accidental
}

/** A stretch reported once as something no harpist could play: where it runs, and how many impossible pedal changes lie in it. */
export interface UnplayableRun {
  from: number
  to: number
  where: string
  changes: number
}

export interface ScoreAnalysis {
  steps: ChartStep[]
  changes: PlannedChange[]
  /**
   * Notes better written on another string, including any written with double
   * accidentals. None is given inside a stretch that cannot be played anyway.
   */
  respellings: Respelling[]
  issues: Issue[]
  /** The string each note of the part is played on, counted up from C0 with seven to the octave; null if none can. */
  strings: Array<number | null>
  /** The stretches reported once, as a whole, as unplayable. */
  runs: UnplayableRun[]
  noteCount: number
  barCount: number
  seconds: number
}

// --- The 2187 pedal settings as numbers --------------------------------------
// A setting is a base-3 number with one digit per letter in LETTERS order:
// 0 flat, 1 natural, 2 sharp.

const N = 2187
const POW3 = [1, 3, 9, 27, 81, 243, 729]
const SEMITONE = [0, 2, 4, 5, 7, 9, 11]
const digitOf = (state: number, letter: number) => Math.floor(state / POW3[letter]) % 3
const pcOf = (letter: number, digit: number) => (SEMITONE[letter] + digit - 1 + 12) % 12

/** For each setting, a 12-bit mask of the pitch classes it sounds. */
const SOUNDS = new Uint16Array(N)
for (let state = 0; state < N; state++) {
  let mask = 0
  for (let letter = 0; letter < 7; letter++) mask |= 1 << pcOf(letter, digitOf(state, letter))
  SOUNDS[state] = mask
}

/** The position of each pedal in each setting, and the first string of a setting that sounds each pitch class (-1 if none). */
const DIGIT = new Uint8Array(N * 7)
const STRING_FOR = new Int8Array(N * 12).fill(-1)
for (let state = 0; state < N; state++) {
  for (let letter = 6; letter >= 0; letter--) {
    DIGIT[state * 7 + letter] = digitOf(state, letter)
    STRING_FOR[state * 12 + pcOf(letter, digitOf(state, letter))] = letter
  }
}
/**
 * The string a note with no spelling of its own is best read on, by pitch
 * class: the commonest name for each (C♯, E♭, F♯, A♭, B♭), as in PC_NAMES.
 */
const USUAL_STRING = [0, 0, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]
/** The position a letter's pedal must be in to sound a pitch class: 0, 1 or 2, or a larger number if it cannot. */
const digitFor = (letter: number, pc: number) => (pc - SEMITONE[letter] + 13) % 12
/** The strings that can sound each pitch class: one for D, G and A naturals, two for every other. */
const STRINGS_FOR = Array.from({ length: 12 }, (_, pc) => [0, 1, 2, 3, 4, 5, 6].filter(letter => digitFor(letter, pc) <= 2))
/** Which foot works each pedal: 0 left (D C B), 1 right (E F G A). */
const FOOT_OF = LETTERS.map(letter => (footOf(letter) === 'left' ? 0 : 1))

/**
 * Whether any setting sounds all of these pitch classes at once, with the
 * given pedals ([letter, position]) where they are said to be.
 */
const playableTogether = (mask: number, held: Array<[number, number]> = []): boolean => {
  for (let state = 0; state < N; state++) {
    if ((SOUNDS[state] & mask) === mask && held.every(([letter, digit]) => DIGIT[state * 7 + letter] === digit)) return true
  }
  return false
}

function settingOf(state: number): Setting {
  const setting = {} as Setting
  LETTERS.forEach((letter, i) => {
    setting[letter] = ACCIDENTALS[digitOf(state, i)]
  })
  return setting
}

/** The setting with every pedal natural. */
const ALL_NATURAL = POW3.reduce((sum, power) => sum + power, 0)

/** How many pedals are away from natural. */
const altered = (state: number) => {
  let count = 0
  for (let letter = 0; letter < 7; letter++) if (digitOf(state, letter) !== 1) count++
  return count
}

/** Strings spelled the long way round: B♯, C♭, E♯, F♭. */
const awkward = (state: number) =>
  (digitOf(state, 6) === 2 ? 1 : 0) + (digitOf(state, 0) === 0 ? 1 : 0) + (digitOf(state, 2) === 2 ? 1 : 0) + (digitOf(state, 3) === 0 ? 1 : 0)

/**
 * Pairs of neighbouring strings that cross when the lower is sharp and the
 * upper flat: E♯ lies above F♭, and B♯ above C♭. Each as [lower letter, upper letter].
 */
const CROSSINGS: Array<[number, number]> = [[2, 3], [6, 0]]
/** For each setting, which of those pairs are crossed in it: bit 0 for E and F, bit 1 for B and C. */
const CROSSED = new Uint8Array(N)
for (let state = 0; state < N; state++) {
  CROSSINGS.forEach(([lower, upper], bit) => {
    if (digitOf(state, lower) === 2 && digitOf(state, upper) === 0) CROSSED[state] |= 1 << bit
  })
}

// --- Moments -----------------------------------------------------------------

/**
 * What some of the notes starting at one moment ask of the strings: a pitch
 * class, and the string it is written for (letter index and pedal position, or
 * -1 where nothing is written).
 */
interface Ask {
  pc: number
  letter: number
  digit: number
  /** When the longest such note stops sounding, for the purpose of a pedal moving under it. */
  until: number
  /** True when only the string named can play it (E♭1: the D string below it has no pedal). */
  forced?: boolean
}

interface Moment {
  time: number
  notes: ScoreNote[]
  /** For each of the notes, which of `asks` it belongs to; -1 for a note on a string with no pedal. */
  askOf: number[]
  /** Pitch classes of the notes starting now. */
  required: number
  /** The written spelling of the notes starting now: [letter index, digit]. */
  written: Array<[number, number]>
  /** Pedals that must be in one position now, whatever else: [letter index, digit]. */
  forced: Array<[number, number]>
  asks: Ask[]
  /** A glissando is passing over the strings at this moment: it starts here, is under way, or arrives. */
  swept: boolean
  /** A glissando that started earlier is under way or arriving: no pedal can have moved since the moment before. */
  inSweep: boolean
  /** When the glissando passing now arrives. */
  sweepEnds: number
}

const EPS = 1e-6
/** How far either side of an awkward change (in seconds) the notes are tried on their other strings. */
const ENHARMONIC_REACH = 2.5
/**
 * The most notes with a choice of string that are tried in every combination
 * (two to this power): a first look, and the full search made only where the
 * first look leaves a change impossible.
 */
const ENHARMONIC_FIRST_LOOK = 10
const ENHARMONIC_CHOICES = 15
/** The most awkward changes in one part that are gone into like this. */
const ENHARMONIC_ROUNDS = 80
/** The most combinations tried in all, so that a part of nothing but chromatic runs does not take for ever. */
const ENHARMONIC_BUDGET = 150_000
/** What a hurried change is taken to cost when looking for a spelling that would take the hurry away. */
const EASIER_TIGHT_COST = 3
/** What it costs to use a pedal position that would need an impossible change. */
const AVOID_COST = 2.5
/**
 * How many times the pedalling is worked out again to get round impossible
 * changes. The first retry finds nearly all there is to find.
 */
const ATTEMPTS = 2
/**
 * What a pedal change costs beyond the move itself (1), by what it asks of
 * the harpist: no time to make it, a foot with too much to do, a string still
 * sounding, or (at most) a change that is only hurried. Tried on some hundreds
 * of generated parts, the results change little for values around these.
 *
 * A hurried change costs less than the difference between a respelled note and
 * a pedal move: a quick pedal is routine for a harpist, and not worth an odd
 * spelling in the part. It only decides between pedallings otherwise equal.
 */
const TOO_FAST_COST = 8
const CROWDED_COST = 8
const RING_COST = 3
const TIGHT_COST = 0.2
/**
 * What it costs, each time, to play on one of two crossed strings (E♯ with F♭,
 * B♯ with C♭) while the other is in use: the fingers find the higher note on
 * the lower string, and a glissando zigzags. Disliked, never forbidden.
 */
const CROSSED_COST = 0.3
/** How long ago (in seconds) the other string may have been played and still count as in use. */
const CROSSED_REACH = 2
/**
 * A stretch is reported once, as a whole, when it holds this many impossible
 * pedal changes within this many seconds: a fast chromatic run, about which
 * there is nothing useful to say change by change.
 */
const RUN_CHANGES = 4
const RUN_SECONDS = 2
/** This many hurried changes for one foot, within this many times the comfortable time for one, are too much as a run. */
const HURRIED_RUN_CHANGES = 3
const HURRIED_RUN_SPAN = 2
/**
 * In a part that was played in (a MIDI file), one note overlapping the next
 * by less than this many seconds is the player's legato, not a note meant to
 * sound on.
 */
const OVERLAP_SECONDS = 0.1
/** A glissando line longer than this many quarter notes is taken to be a mistake in the file, and is not followed. */
const LONGEST_GLISSANDO = 16
/** A 47-string concert harp: C1 to G7, reaching C♭1 and G♯7 with the pedals. */
const CONCERT_HARP: Instrument = {
  lowest: 23,
  highest: 104,
  tooLow: 'Below the lowest string of a concert harp (C1).',
  tooHigh: 'Above the highest string of a concert harp (G7).',
  // The first wire string is G2: the right hand does not comfortably go below it
  rightHandLowest: 43,
  // Harmonics speak reliably only in the middle of the instrument, about C3 to G5 as written
  harmonics: [48, 79]
}

// --- The lowest strings ----------------------------------------------------------

/** The strings at the very bottom, counting from C0 with seven to the octave: C1 and D1 have no pedal, E1 has. */
const C1_STRING = 7
const D1_STRING = 8
const E1_STRING = 9

/**
 * The lowest C and D strings of a concert harp are not joined to the pedals:
 * each is tuned by hand before the piece and stays as it is. So the notes
 * down there have to agree about how the two are tuned. Where they do not,
 * a note may still be had from its neighbour: C♯1 is D♭1 on the D string
 * (if nothing wants that string as D or D♯), and D♯1 is E♭1 on the E string,
 * which has a pedal like any other.
 *
 * Every way of tuning the two strings is tried, and the one kept that leaves
 * fewest notes without a string, then moves fewest off the string they were
 * written for.
 */
function planLowestStrings(notes: ScoreNote[]) {
  /** The string that plays each note on a string with no pedal. */
  const fixed = new Map<ScoreNote, number>()
  /** Notes sounding E♭1 that go to the E string. */
  const onE = new Set<ScoreNote>()
  /** Notes that no string is left for: their string is wanted at another pitch. */
  const clashing = new Set<ScoreNote>()
  /** How the C1 and D1 strings are tuned (0 flat, 1 natural, 2 sharp), or null if unused. */
  const tuned: Array<number | null> = [null, null]
  const low = notes.filter(note => note.midi >= 23 && note.midi <= 27)
  if (low.length === 0) return { fixed, onE, clashing, tuned }

  const CLASH = 1000
  const MOVED = 1.25
  /** Where a note goes when the C1 string is tuned `c` and the D1 string `d`, and what that costs. */
  const place = (note: ScoreNote, c: number, d: number): { string: number; cost: number } => {
    const spelled = Boolean(note.letter && note.accidental && !note.doubleAccidental)
    if (note.midi === 23) return { string: C1_STRING, cost: c === 0 ? 0 : CLASH }
    if (note.midi === 24) return { string: C1_STRING, cost: c === 1 ? 0 : CLASH }
    if (note.midi === 26) return { string: D1_STRING, cost: d === 1 ? 0 : CLASH }
    if (note.midi === 25) {
      const wantsD = spelled && note.letter === 'D'
      const [own, other] = wantsD ? [D1_STRING, C1_STRING] : [C1_STRING, D1_STRING]
      const has = (string: number) => (string === C1_STRING ? c === 2 : d === 0)
      return has(own) ? { string: own, cost: 0 } : has(other) ? { string: other, cost: MOVED } : { string: own, cost: CLASH }
    }
    // D♯1 as written stays on the D string if that can be tuned sharp; otherwise, and for E♭1, the E string
    const wantsD = spelled && note.letter === 'D' && !note.spellingAssumed
    if (wantsD && d === 2) return { string: D1_STRING, cost: 0 }
    return { string: E1_STRING, cost: wantsD ? MOVED : 0 }
  }

  let best = [1, 1]
  let least = Infinity
  for (let c = 0; c < 3; c++) {
    for (let d = 0; d < 3; d++) {
      // All else equal, the strings are left natural
      let cost = (c === 1 ? 0 : 0.001) + (d === 1 ? 0 : 0.001)
      for (const note of low) cost += place(note, c, d).cost
      if (cost < least - 1e-9) {
        least = cost
        best = [c, d]
      }
    }
  }
  for (const note of low) {
    const { string, cost } = place(note, best[0], best[1])
    if (string === E1_STRING) {
      onE.add(note)
      continue
    }
    fixed.set(note, string)
    if (cost >= CLASH) clashing.add(note)
    else tuned[string - C1_STRING] = best[string - C1_STRING]
  }
  return { fixed, onE, clashing, tuned }
}

type LowestStrings = ReturnType<typeof planLowestStrings>

function buildMoments(notes: ScoreNote[], lowest: LowestStrings, soundsUntil: (note: ScoreNote) => number): Moment[] {
  const moments: Moment[] = []
  for (const note of notes) {
    let moment = moments[moments.length - 1]
    if (!moment || note.start - moment.time > EPS) {
      moment = { time: note.start, notes: [], askOf: [], required: 0, written: [], forced: [], asks: [], swept: false, inSweep: false, sweepEnds: -Infinity }
      moments.push(moment)
    }
    moment.notes.push(note)
    // A string with no pedal asks nothing of the pedals
    if (lowest.fixed.has(note)) {
      moment.askOf.push(-1)
      continue
    }
    const pc = note.midi % 12
    moment.required |= 1 << pc
    let letter = -1
    let digit = -1
    const forced = lowest.onE.has(note)
    if (forced) {
      // E♭1 has one string only: the E string, with its pedal at flat
      letter = 2
      digit = 0
      if (!moment.forced.some(([l]) => l === letter)) moment.forced.push([letter, digit])
    } else if (note.letter && note.accidental && !note.doubleAccidental) {
      letter = LETTERS.indexOf(note.letter)
      digit = ACCIDENTALS.indexOf(note.accidental)
      if (!moment.written.some(([l, d]) => l === letter && d === digit)) moment.written.push([letter, digit])
    }
    const until = soundsUntil(note)
    let index = moment.asks.findIndex(found => found.pc === pc && found.letter === letter && found.digit === digit && Boolean(found.forced) === forced)
    if (index < 0) {
      index = moment.asks.length
      moment.asks.push({ pc, letter, digit, until, ...(forced ? { forced } : {}) })
    } else {
      moment.asks[index].until = Math.max(moment.asks[index].until, until)
    }
    moment.askOf.push(index)
  }

  // ---- Glissandi: from the note a line leaves to the note it reaches, every
  // string is being played, as the pedals then stand
  const arrivals = notes.filter(note => note.gliss === 'stop')
  const taken = new Set<ScoreNote>()
  for (const note of notes) {
    if (note.gliss !== 'start') continue
    const arrival = arrivals.find(other => !taken.has(other) && other.start > note.start + EPS)
    if (!arrival || arrival.start - note.start > LONGEST_GLISSANDO) continue
    taken.add(arrival)
    for (const moment of moments) {
      if (moment.time < note.start - EPS) continue
      if (moment.time > arrival.start + EPS) break
      moment.swept = true
      moment.sweepEnds = Math.max(moment.sweepEnds, arrival.start)
      if (moment.time > note.start + EPS) moment.inSweep = true
    }
  }
  return moments
}

// --- The analysis --------------------------------------------------------------

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** "0.4 s" or "1 s", for saying how long a change needs. */
const inSeconds = (seconds: number) => `${Number(seconds.toFixed(2))} s`
/** "A, B and C". */
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

type Derived = ReturnType<typeof derivePedalling>

/** For each moment, the string (by letter index) that plays each thing the moment asks for; -1 where none can. */
type Assignment = Int8Array[]

/** One playing of a letter's strings: the moment, the pedal position it needs, and when its notes end. */
interface Use {
  moment: number
  digit: number
  /** When its notes stop sounding, for the purpose of a pedal moving under them. */
  until: number
  /** The notes played, each on one string of the letter. None when a glissando plays the strings in passing. */
  notes: ScoreNote[]
  /** True when the strings are played by a glissando passing over them, not by a note written for them. */
  swept?: boolean
}

/** The strings a path of settings plays each note on: the string written wherever it sounds the note, otherwise the other. */
function assignmentOf(moments: Moment[], path: Int16Array): Assignment {
  return moments.map((moment, index) => Int8Array.from(moment.asks, ask =>
    ask.letter >= 0 && DIGIT[path[index] * 7 + ask.letter] === ask.digit ? ask.letter : ask.forced ? -1 : STRING_FOR[path[index] * 12 + ask.pc]
  ))
}

/** From the string that plays each note: the pedal changes, the time for each, and the notes better respelled. */
function derivePedalling(part: ScorePart, moments: Moment[], assign: Assignment, options: AnalysisOptions) {
  const uses: Use[][] = LETTERS.map(() => []) // each playing of each letter's strings, in order
  const respellings: Respelling[] = []
  const doubles: Respelling[] = []
  const indexOf = new Map(part.notes.map((note, i) => [note, i]))
  const stringOf = new Map<ScoreNote, number>() // note -> letter index of the string that plays it

  moments.forEach((moment, index) => {
    const strings = assign[index]
    moment.asks.forEach((ask, j) => {
      const letter = strings[j]
      if (letter < 0) return // part of a chord already reported as impossible
      const list = uses[letter]
      const last = list[list.length - 1]
      if (last && last.moment === index) last.until = Math.max(last.until, ask.until)
      else list.push({ moment: index, digit: digitFor(letter, ask.pc), until: ask.until, notes: [] })
    })
    // A glissando plays every string, as its pedal stands. (A string not yet
    // played in the piece is set from the start as it is first wanted, so it
    // needs no entry.)
    if (moment.swept) {
      for (const list of uses) {
        const last = list[list.length - 1]
        if (last && last.moment !== index) list.push({ moment: index, digit: last.digit, until: moment.sweepEnds, notes: [], swept: true })
      }
    }

    moment.notes.forEach((note, n) => {
      const asked = moment.askOf[n]
      const letter = asked >= 0 ? strings[asked] : -1
      if (letter < 0) return
      stringOf.set(note, letter)
      uses[letter][uses[letter].length - 1].notes.push(note)

      const spelled = Boolean(note.letter && note.accidental && !note.doubleAccidental)
      const writtenLetter = spelled ? LETTERS.indexOf(note.letter!) : -1
      if (!note.doubleAccidental && (writtenLetter < 0 || letter === writtenLetter)) return
      const accidental = ACCIDENTALS[digitFor(letter, note.midi % 12)]
      const respelling = {
        at: note.start,
        where: '', // put into words once the pedalling is settled
        playAs: noteName(LETTERS[letter], accidental),
        playAsNote: pitchName(LETTERS[letter], accidental, note.midi),
        writtenNote: writtenPitch(note),
        note: indexOf.get(note) ?? -1,
        letter: LETTERS[letter],
        accidental
      }
      if (note.doubleAccidental) {
        doubles.push({ ...respelling, written: 'a double accidental', writtenNote: 'a double accidental' })
      } else {
        respellings.push({ ...respelling, written: noteName(note.letter!, note.accidental!), ...(note.spellingAssumed ? { assumed: true } : {}) })
      }
    })
  })

  // A pedal change runs from one use of its strings to the next use that needs
  // another position.
  const changes: Array<PlannedChange & { fromMoment: number; toMoment: number; done: number }> = []
  let start = ALL_NATURAL
  for (let letter = 0; letter < 7; letter++) {
    const list = uses[letter]
    if (list.length === 0) continue
    // The piece starts with each pedal where its strings are first played
    start += (list[0].digit - 1) * POW3[letter]
    let rings = -Infinity // when the last of the notes on these strings stops sounding
    // The notes on these strings that may not yet have stopped, as they are written, with when each ends in seconds
    let sounding: Array<{ note: ScoreNote; ends: number }> = []
    let over = -Infinity // when the last of those known to have stopped did so, in seconds
    for (let k = 1; k < list.length; k++) {
      const previous = list[k - 1]
      rings = Math.max(rings, previous.until)
      for (const note of previous.notes) sounding.push({ note, ends: secondsAt(part, note.start + note.duration) })
      const from = previous.digit
      const to = list[k].digit
      if (from === to) continue
      const after = moments[previous.moment].time
      const by = moments[list[k].moment].time
      const needed = secondsAt(part, by)
      const seconds = needed - secondsAt(part, after)
      const verdict: Verdict = seconds >= options.comfortableSeconds ? 'fine' : seconds >= options.minimumSeconds ? 'tight' : 'too-fast'
      const ringing = rings > by + EPS
      const duringGliss = moments[list[k].moment].inSweep
      // The time shown counts from when the strings were last plucked. A note
      // written to sound nearly until the change (or beyond it) leaves the
      // pedal less: unless the same string is plucked again for the new note,
      // which stops it in any case. `held` is the latest such note.
      sounding = sounding.filter(({ ends }) => {
        if (ends > needed - options.minimumSeconds + EPS) return true
        over = Math.max(over, ends)
        return false
      })
      let held: { note: ScoreNote; ends: number } | undefined
      let rung: { note: ScoreNote; ends: number } | undefined
      for (const still of sounding) {
        if (!rung || still.ends > rung.ends) rung = still
        // Strings of one letter lie an octave apart: within a tone, it is the same string
        if (list[k].notes.some(note => Math.abs(note.midi - still.note.midi) <= 2)) continue
        if (!held || still.ends > held.ends) held = still
      }
      const silence = Math.min(seconds, needed - (held ? held.ends : over))
      const named = ringing ? rung ?? held : held
      changes.push({
        letter: LETTERS[letter],
        from: ACCIDENTALS[from],
        to: ACCIDENTALS[to],
        foot: footOf(LETTERS[letter]),
        by,
        where: '', // put into words once the pedalling is settled
        after,
        seconds,
        verdict,
        crowded: false,
        ringing,
        silence,
        cutShort: Boolean(held) && !ringing && !duringGliss && verdict !== 'too-fast',
        ...(named ? { held: writtenPitch(named.note) } : {}),
        ...(duringGliss ? { duringGliss } : {}),
        ...(previous.swept ? { afterGliss: true } : {}),
        fromMoment: previous.moment,
        toMoment: list[k].moment,
        done: -Infinity
      })
    }
  }
  changes.sort((a, b) => a.by - b.by || LETTERS.indexOf(a.letter) - LETTERS.indexOf(b.letter))

  // Each foot moves one pedal at a time, and takes longer to get to another
  // pedal than to move the one it is resting on. Does each foot get through
  // its work in time, taking the changes in whatever order suits it?
  for (const foot of ['left', 'right'] as const) {
    const mine = changes.filter(change => change.foot === foot)
    const jobs = mine.map(change => ({
      release: change.after === null ? -Infinity : secondsAt(part, change.after),
      deadline: secondsAt(part, change.by),
      key: LETTERS.indexOf(change.letter)
    }))
    const { late, done } = schedule(jobs, options.minimumSeconds, options.footSeconds)
    mine.forEach((change, index) => {
      if (late[index] && change.verdict !== 'too-fast') change.crowded = true
      change.done = done[index]
    })
  }

  return { changes, respellings, doubles, stringOf, start, uses, assign }
}

export function analysePart(part: ScorePart, custom: Partial<AnalysisOptions> = {}): ScoreAnalysis {
  const options = { ...DEFAULT_OPTIONS, ...custom }
  const notes = part.notes.filter(note => Number.isFinite(note.midi))
  const lowest = planLowestStrings(notes)
  // In a part that was played in, a note held a moment into the next is not meant to sound on
  const soundsUntil = (note: ScoreNote) => {
    const end = note.start + note.duration
    return part.snap ? Math.max(note.start, positionAt(part, secondsAt(part, end) - OVERLAP_SECONDS)) : end
  }
  const moments = buildMoments(notes, lowest, soundsUntil)
  const { report, issues } = createReport(part)
  // Nothing was written in a MIDI file: the names of its notes are assumed, and advice is about strings, not spelling
  const assumed = notes.some(note => note.spellingAssumed)

  const end = notes.reduce((latest, note) => Math.max(latest, note.start + note.duration), 0)
  if (moments.length === 0) {
    return { steps: [], changes: [], respellings: [], issues: [], strings: [], runs: [], noteCount: 0, barCount: part.writtenBars ?? part.bars.length, seconds: secondsAt(part, end) }
  }

  /** Whether one setting can sound a set of pitch classes: asked often, so each answer is kept for the length of this analysis. */
  const together = new Map<number, boolean>()
  const soundTogether = (mask: number): boolean => {
    let known = together.get(mask)
    if (known === undefined) together.set(mask, (known = playableTogether(mask)))
    return known
  }
  /** The fewest of a chord's pitch classes that already cannot be played together. */
  const smallestClash = (mask: number): number => {
    const size = (bits: number) => {
      let count = 0
      for (let rest = bits; rest; rest &= rest - 1) count++
      return count
    }
    let clash = mask
    for (let subset = mask; subset > 0; subset = (subset - 1) & mask) {
      if (size(subset) < size(clash) && !soundTogether(subset)) clash = subset
    }
    return clash
  }

  // What each moment asks of the pedals: the notes that start then. Notes still
  // sounding from earlier ask that their own pedals stay put, which is a matter
  // of how the pedals move and is weighed below.
  const NOTHING_FORCED: Array<[number, number]> = []
  const needs = moments.map(moment => {
    if (moment.forced.length === 0 ? soundTogether(moment.required) : playableTogether(moment.required, moment.forced)) return moment.required
    const clash = soundTogether(moment.required) ? moment.required : smallestClash(moment.required)
    const clashing = moment.notes.filter((note, n) => moment.askOf[n] >= 0 && clash & (1 << (note.midi % 12))).sort((a, b) => a.midi - b.midi)
    report(
      'problem', 'impossible',
      'These notes cannot be played together: no pedal setting has all of them at once. One pedal moves every string of its letter, in every octave. Change or leave out one of the notes named.',
      moment.time,
      [...new Set(clashing.map(writtenPitch))].join(' ')
    )
    return 0
  })
  const forcedAt = moments.map((moment, index) => (needs[index] === 0 ? NOTHING_FORCED : moment.forced))
  // Strings chosen by hand. A moment that asks for a pinned note holds its string at that note, and bars every
  // other string from sounding it, so that the note cannot be given to the other after all.
  const NOTHING_CHOSEN = { held: NOTHING_FORCED, barred: NOTHING_FORCED }
  const pins = options.pins ?? []
  const chosenAt = moments.map((moment, index) => {
    const here = pins.filter(pin => moment.time >= pin.from - EPS && moment.time < pin.to - EPS && needs[index] & (1 << pin.pitchClass))
    if (here.length === 0) return NOTHING_CHOSEN
    const held: Array<[number, number]> = []
    const barred: Array<[number, number]> = []
    for (const pin of here) {
      const chosen = LETTERS.indexOf(pin.letter)
      for (let letter = 0; letter < 7; letter++) {
        for (let digit = 0; digit < 3; digit++) {
          if (pcOf(letter, digit) === pin.pitchClass) (letter === chosen ? held : barred).push([letter, digit])
        }
      }
    }
    return { held, barred }
  })

  // ---- The cheapest pedalling: a forward pass finds the cheapest way to reach
  // every setting at every moment, a backward pass reads off the best path.
  // `discouraged` lists pedal positions to avoid at given moments.
  //
  // What a change asks of the harpist depends on how long ago its strings were
  // last played, which the setting alone does not say. So alongside the cost
  // of reaching each setting is kept, for the cheapest way of reaching it, when
  // each letter's strings were last played and in which position, how long
  // their notes ring, and when each foot is next free. A pedal move is weighed
  // as it is made, by the time since its strings were last played: so the
  // cheapest pedalling makes each move at the last moment, when that time is
  // the whole of what the harpist has.
  const times = moments.map(moment => secondsAt(part, moment.time))
  const { minimumSeconds, comfortableSeconds, footSeconds } = options
  const respellCost = options.keepSpelling ? 1000 : options.respellCost
  // Where a note has no spelling at all, pedallings that cost the same are told
  // apart by how plainly they spell the notes. Small enough never to outweigh a
  // pedal move, however long the part.
  const unusualCost = 0.02 / moments.length
  const tightSpan = Math.max(EPS, comfortableSeconds - minimumSeconds)

  // Which settings each moment allows, and which it can still come to. The
  // pedals are moved one letter at a time, C first and B last: once a letter
  // has had its turn it stays where it is for this moment. So a setting whose
  // pedals so far (C up to the letter in hand) are not those of any setting
  // the moment allows can lead nowhere, and moves into it need not be weighed.
  // `open[letter]` says, for each way of setting the pedals from C up to that
  // letter, whether some setting the moment allows has them so; the last,
  // for B, is simply the settings allowed. Moments that ask the same share one.
  const openings = new Map<string, Uint8Array[]>()
  const openAt = moments.map((_, index) => {
    const needed = needs[index]
    const { held, barred } = chosenAt[index]
    const forced = held.length === 0 ? forcedAt[index] : [...forcedAt[index], ...held]
    const key = forced.length === 0 && barred.length === 0 ? String(needed) : `${needed}|${forced.join(';')}|${barred.join(';')}`
    let open = openings.get(key)
    if (!open) {
      open = POW3.map(power => new Uint8Array(power * 3))
      const allowed = open[6]
      const fill = (holding: Array<[number, number]>, barring: Array<[number, number]>) => {
        let any = false
        for (let state = 0; state < N; state++) {
          if (
            (SOUNDS[state] & needed) === needed &&
            holding.every(([letter, digit]) => DIGIT[state * 7 + letter] === digit) &&
            barring.every(([letter, digit]) => DIGIT[state * 7 + letter] !== digit)
          ) {
            allowed[state] = 1
            any = true
          }
        }
        return any
      }
      // A choice that no setting can honour with the other notes of its moment is let go there
      if (!fill(forced, barred) && (held.length > 0 || barred.length > 0)) fill(forcedAt[index], NOTHING_FORCED)
      for (let letter = 5; letter >= 0; letter--) {
        const size = POW3[letter + 1]
        const wider = open[letter + 1]
        for (let low = 0; low < size; low++) open[letter][low] = wider[low] | wider[low + size] | wider[low + 2 * size]
      }
      openings.set(key, open)
    }
    return open
  })

  const solve = (discouraged: Map<number, Array<[number, number]>>): Int16Array => {
    const cost = new Float64Array(N)
    const origins: Int16Array[] = []
    const identity = new Int16Array(N)
    for (let state = 0; state < N; state++) identity[state] = state

    // For each setting: the position each letter's strings were last played in
    // (-1 if never), when (in seconds), and when their notes end (in quarters)
    let lastDigit = new Int8Array(N * 7).fill(-1)
    let lastUse = new Float64Array(N * 7)
    let rings = new Float64Array(N * 7).fill(-Infinity)
    let nextDigit = new Int8Array(N * 7)
    let nextUse = new Float64Array(N * 7)
    let nextRings = new Float64Array(N * 7)
    // When each foot has finished the moves made so far, in seconds
    let leftFree = new Float64Array(N).fill(-Infinity)
    let rightFree = new Float64Array(N).fill(-Infinity)
    let leftNext = new Float64Array(N)
    let rightNext = new Float64Array(N)

    moments.forEach((moment, index) => {
      let origin = identity
      const now = times[index]
      // A glissando under way plays every string: no pedal can move during it
      const sweeping = moment.inSweep
      if (index > 0) {
        // Allow any pedals to move, one letter at a time; within one letter the
        // three positions only exchange with one another. A move costs one,
        // and more if the harpist has no time for it: that depends on the
        // setting the move starts from, whose history `origin` leads back to.
        origin = identity.slice()
        leftNext.set(leftFree)
        rightNext.set(rightFree)
        const origin_ = origin
        const ringsBy = moment.time + EPS
        for (let letter = 0; letter < 7; letter++) {
          const stride = POW3[letter]
          const period = stride * 3
          const leftFoot = FOOT_OF[letter] === 0
          const open = openAt[index][letter]
          /**
           * Try reaching, from a setting with the given cost, history and feet, one or
           * both of the settings that have this letter's pedal elsewhere (`to1` with the
           * pedal in position `digit1`, `to2` in `digit2`; `try1` and `try2` say which).
           * What the move asks of the harpist is the same for both, unless one of them
           * only puts the pedal back where its strings were last played: so it is
           * weighed once.
           */
          const move = (from: number, origin: number, left: number, right: number, to1: number, digit1: number, try1: boolean, to2: number, digit2: number, try2: boolean) => {
            const at = origin * 7 + letter
            const last = lastDigit[at]
            let penalty = 0
            let movedLeft = left
            let movedRight = right
            if (last >= 0) {
              const played = lastUse[at]
              const gap = now - played
              const free = leftFoot ? left : right
              const finish = Math.max(played + minimumSeconds, free + footSeconds)
              if (sweeping || gap < minimumSeconds) penalty = TOO_FAST_COST
              else if (finish > now + EPS) penalty = CROWDED_COST
              else if (gap < comfortableSeconds) penalty = (TIGHT_COST * (comfortableSeconds - gap)) / tightSpan
              if (rings[at] > ringsBy) penalty += RING_COST
              const done = finish < now ? finish : now
              if (leftFoot) movedLeft = done
              else movedRight = done
            }
            if (try1) {
              // Back where the strings were last played (or never played at all), nothing is asked but the move itself
              const away = last >= 0 && last !== digit1
              const reached = from + 1 + (away ? penalty : 0)
              if (reached < cost[to1]) {
                cost[to1] = reached
                origin_[to1] = origin
                leftNext[to1] = away ? movedLeft : left
                rightNext[to1] = away ? movedRight : right
              }
            }
            if (try2) {
              const away = last >= 0 && last !== digit2
              const reached = from + 1 + (away ? penalty : 0)
              if (reached < cost[to2]) {
                cost[to2] = reached
                origin_[to2] = origin
                leftNext[to2] = away ? movedLeft : left
                rightNext[to2] = away ? movedRight : right
              }
            }
          }
          // Settings that differ only in this letter's pedal are taken three at a time
          for (let offset = 0; offset < stride; offset++) {
            // Whether each of the three can still come to a setting this moment allows:
            // that depends on the pedals up to this one only
            const openA = open[offset] === 1
            const openB = open[offset + stride] === 1
            const openC = open[offset + 2 * stride] === 1
            if (!openA && !openB && !openC) continue
            for (let block = 0; block < N; block += period) {
              const a = block + offset
              const b = a + stride
              const c = b + stride
              const ca = cost[a]
              const cb = cost[b]
              const cc = cost[c]
              // Nothing to gain where the three are level, or none can be reached
              if (ca === cb && cb === cc) continue
              const oa = origin[a]
              const ob = origin[b]
              const oc = origin[c]
              const la = leftNext[a]
              const lb = leftNext[b]
              const lc = leftNext[c]
              const ra = rightNext[a]
              const rb = rightNext[b]
              const rc = rightNext[c]
              // From each of the three as it stood, to the other two. A move costs at
              // least one: most are ruled out by that alone
              const ab = openB && ca + 1 < cost[b]
              const ac = openC && ca + 1 < cost[c]
              if (ab || ac) move(ca, oa, la, ra, b, 1, ab, c, 2, ac)
              const ba = openA && cb + 1 < cost[a]
              const bc = openC && cb + 1 < cost[c]
              if (ba || bc) move(cb, ob, lb, rb, a, 0, ba, c, 2, bc)
              const ca_ = openA && cc + 1 < cost[a]
              const cb_ = openB && cc + 1 < cost[b]
              if (ca_ || cb_) move(cc, oc, lc, rc, a, 0, ca_, b, 1, cb_)
            }
          }
        }
        ;[leftFree, leftNext] = [leftNext, leftFree]
        ;[rightFree, rightNext] = [rightNext, rightFree]
      }
      origins.push(origin)

      const allowed = openAt[index][6]
      const avoid = discouraged.get(index)
      const { written, asks } = moment
      for (let state = 0; state < N; state++) {
        if (allowed[state] === 0) {
          cost[state] = Infinity
          continue
        }
        const base = state * 7
        let extra = 0
        // A written note that this setting has to play on another string
        for (let w = 0; w < written.length; w++) {
          if (DIGIT[base + written[w][0]] !== written[w][1]) extra += respellCost
        }
        // At the outset, strings that are never told otherwise are best left
        // natural, and plain spellings are easier to read than B♯, C♭, E♯ and F♭
        if (index === 0) extra += awkward(state) * 0.01 + altered(state) * 0.001
        // Pedal positions found, on an earlier attempt, to need an impossible change here
        if (avoid) for (const [letter, digit] of avoid) if (DIGIT[base + letter] === digit) extra += AVOID_COST
        cost[state] += extra

        // The setting inherits what is known of the way it was reached (only
        // settings possible now are ever the way to a later one), and the
        // strings played now are noted
        const from = origin[state] * 7
        for (let letter = 0; letter < 7; letter++) {
          nextDigit[base + letter] = lastDigit[from + letter]
          nextUse[base + letter] = lastUse[from + letter]
          nextRings[base + letter] = rings[from + letter]
        }
        for (let k = 0; k < asks.length; k++) {
          const ask = asks[k]
          const letter = ask.letter >= 0 && DIGIT[base + ask.letter] === ask.digit ? ask.letter : ask.forced ? -1 : STRING_FOR[state * 12 + ask.pc]
          if (letter < 0) continue
          if (ask.letter < 0 && letter !== USUAL_STRING[ask.pc]) cost[state] += unusualCost
          // The first note found on a string this moment sets the time; later ones can only lengthen the ring
          if (nextUse[base + letter] !== now || nextDigit[base + letter] !== DIGIT[base + letter]) {
            nextDigit[base + letter] = DIGIT[base + letter]
            nextUse[base + letter] = now
          }
          if (ask.until > nextRings[base + letter]) nextRings[base + letter] = ask.until
        }
        // A glissando passing now plays every string, as its pedal stands
        if (moment.swept) {
          for (let letter = 0; letter < 7; letter++) {
            nextDigit[base + letter] = DIGIT[base + letter]
            nextUse[base + letter] = now
            if (moment.sweepEnds > nextRings[base + letter]) nextRings[base + letter] = moment.sweepEnds
          }
        }
        // Two strings that cross, one of them played now and the other in use
        const crossed = CROSSED[state]
        if (crossed) {
          for (let bit = 0; bit < 2; bit++) {
            if (!(crossed & (1 << bit))) continue
            const lower = base + CROSSINGS[bit][0]
            const upper = base + CROSSINGS[bit][1]
            if (nextDigit[lower] !== 2 || nextDigit[upper] !== 0) continue
            const earlier = Math.min(nextUse[lower], nextUse[upper])
            if (Math.max(nextUse[lower], nextUse[upper]) === now && now - earlier <= CROSSED_REACH) cost[state] += CROSSED_COST
          }
        }
      }
      ;[lastDigit, nextDigit] = [nextDigit, lastDigit]
      ;[lastUse, nextUse] = [nextUse, lastUse]
      ;[rings, nextRings] = [nextRings, rings]
    })

    const path = new Int16Array(moments.length)
    let best = 0
    for (let state = 1; state < N; state++) if (cost[state] < cost[best]) best = state
    path[moments.length - 1] = best
    for (let i = moments.length - 1; i > 0; i--) path[i - 1] = origins[i][path[i]]
    return path
  }

  // ---- Stretches that no choice of strings can save. In less than the least
  // time a pedal needs, each letter's strings can be in one position only: so
  // notes within such a moment that no one setting holds cost a change there
  // is no time for, however they are spelled. Where four such moments, each
  // clear of the last, fall within two seconds, the stretch is a fast
  // chromatic run, reported once as a whole, and not gone into note by note.
  const hopeless: Array<[number, number]> = [] // first and last moment of each
  for (let first = 0; first < moments.length; ) {
    let mask = 0
    let last = -1
    for (let m = first; m < moments.length && times[m] - times[first] < minimumSeconds - EPS; m++) {
      mask |= needs[m]
      if (m > first && !soundTogether(mask)) {
        last = m
        break
      }
    }
    if (last < 0) {
      first++
    } else {
      hopeless.push([first, last])
      first = last + 1
    }
  }
  /** Stretches of the part, in quarter notes, that are unplayable as a whole. */
  const stretches: Array<[number, number]> = []
  for (let k = 0; k + RUN_CHANGES - 1 < hopeless.length; k++) {
    const last = hopeless[k + RUN_CHANGES - 1][1]
    if (times[last] - times[hopeless[k][0]] <= RUN_SECONDS) stretches.push([moments[hopeless[k][0]].time, moments[last].time])
  }
  const mergeStretches = () => {
    stretches.sort((a, b) => a[0] - b[0])
    for (let k = stretches.length - 1; k > 0; k--) {
      if (stretches[k][0] > stretches[k - 1][1] + EPS) continue
      stretches[k - 1][1] = Math.max(stretches[k - 1][1], stretches[k][1])
      stretches.splice(k, 1)
    }
  }
  mergeStretches()
  const inStretch = (position: number) => stretches.some(([from, to]) => position >= from - EPS && position <= to + EPS)

  // Solve; if any change is too fast for a foot, or one foot is given more
  // than it can do, discourage those moves and solve again. Each attempt adds
  // to what is discouraged, and the best pedalling found is the one kept.
  const discouraged = new Map<number, Array<[number, number]>>()
  const unplayable = (change: PlannedChange) => change.verdict === 'too-fast' || change.crowded || Boolean(change.duringGliss)
  const hurried = (change: PlannedChange) => change.verdict === 'tight' || change.ringing
  /** How bad a pedalling is: impossible changes first, then hurried ones, then how much it rewrites. */
  const badness = (found: Derived) =>
    found.changes.filter(unplayable).length * 1e6 +
    found.changes.filter(hurried).length * 1e3 +
    found.changes.length + found.respellings.length
  const deriveFrom = (path: Int16Array) => derivePedalling(part, moments, assignmentOf(moments, path), options)
  let derived: Derived = deriveFrom(solve(discouraged))
  let latest = derived
  // (Not for changes inside a stretch already known to be unplayable however it is spelled.)
  const avoidable = (change: PlannedChange) => unplayable(change) && !inStretch(change.by)
  for (let attempt = 0; attempt < ATTEMPTS && latest.changes.some(avoidable); attempt++) {
    let added = false
    for (const change of latest.changes) {
      if (!avoidable(change)) continue
      const letter = LETTERS.indexOf(change.letter)
      const avoid: Array<[number, number]> = [
        [change.fromMoment, ACCIDENTALS.indexOf(change.from)],
        [change.toMoment, ACCIDENTALS.indexOf(change.to)]
      ]
      for (const [moment, digit] of avoid) {
        const list = discouraged.get(moment) ?? []
        if (!list.some(([l, d]) => l === letter && d === digit)) {
          list.push([letter, digit])
          discouraged.set(moment, list)
          added = true
        }
      }
    }
    if (!added) break
    latest = deriveFrom(solve(discouraged))
    if (badness(latest) < badness(derived)) derived = latest
  }

  // ---- Every enharmonic way round. The search above weighs each setting by
  // the cheapest way of reaching it, which is nearly always the best but not
  // provably so. So around a change that is still impossible (or, on request,
  // one that is hurried), every way of giving the nearby notes to one or other
  // of the strings that can sound them is tried, and the cheapest kept. A
  // change is said to be impossible only when none of them makes it possible.
  type Planned = Derived['changes'][number]
  const keyOf = (change: Planned) => `${change.letter}${change.fromMoment}:${change.toMoment}`
  /** The moments at which a glissando is passing, in order. */
  const sweeps = moments.flatMap((moment, index) => (moment.swept ? [index] : []))
  let combinationsTried = 0
  /** Changes around which there were too many notes to try every spelling. */
  const notExhausted = new Set<string>()
  const improveAround = (found: Derived, change: Planned, tightCost: number, impossibleCost: number, most: number): Assignment | null => {
    const assign = found.assign
    const from = change.fromMoment
    const to = change.toMoment
    let lo = from
    let hi = to
    // (Not into a stretch that is unplayable whatever is done: there is nothing to be gained by respelling it.)
    while (lo > 0 && times[lo - 1] >= times[from] - ENHARMONIC_REACH && !inStretch(moments[lo - 1].time)) lo--
    while (hi < moments.length - 1 && times[hi + 1] <= times[to] + ENHARMONIC_REACH && !inStretch(moments[hi + 1].time)) hi++
    /** How many of the things asked for in a stretch could be played on either of two strings. */
    const choicesIn = (first: number, last: number) => {
      let count = 0
      for (let m = first; m <= last; m++) {
        moments[m].asks.forEach((ask, j) => {
          if (assign[m][j] >= 0 && !ask.forced && STRINGS_FOR[ask.pc].length > 1) count++
        })
      }
      return count
    }
    // Too many to try them all: draw the stretch in, from whichever end lies further from the change
    const wanted = choicesIn(lo, hi)
    while (choicesIn(lo, hi) > most && (lo < from || hi > to)) {
      if (lo < from && (hi === to || times[from] - times[lo] >= times[hi] - times[to])) lo++
      else hi--
    }
    const within = choicesIn(lo, hi)
    const exhaustive = within === wanted && within <= most && combinationsTried <= ENHARMONIC_BUDGET
    if (exhaustive) notExhausted.delete(keyOf(change))
    else notExhausted.add(keyOf(change))
    if (within > most || combinationsTried > ENHARMONIC_BUDGET) return null
    combinationsTried += 2 ** within

    // What happens in the stretch, in order: each thing asked for (`choice` numbers those with two
    // strings to choose from), and each moment at which a glissando passes over every string
    interface Entry { moment: number; index: number; pc: number; until: number; written: number; string: number; choice: number }
    const entries: Entry[] = []
    const events: Array<Entry | number> = []
    const options_: number[][] = []
    let current = 0
    for (let m = lo; m <= hi; m++) {
      moments[m].asks.forEach((ask, j) => {
        const string = assign[m][j]
        if (string < 0) return
        const either = STRINGS_FOR[ask.pc]
        let choice = -1
        if (either.length > 1 && !ask.forced) {
          choice = options_.length
          options_.push(either)
          if (either[1] === string) current |= 1 << choice
        }
        const entry = { moment: m, index: j, pc: ask.pc, until: ask.until, written: ask.letter, string, choice }
        entries.push(entry)
        events.push(entry)
      })
      if (moments[m].swept) events.push(m)
    }
    if (options_.length === 0) return null

    // What stays as it is on either side: each letter's last playing before the stretch and first after it,
    // how long its earlier notes ring, and when each foot is free of the changes made before
    const before = found.uses.map(list => {
      let last: Use | undefined
      let rings = -Infinity
      for (const use of list) {
        if (use.moment >= lo) break
        last = use
        rings = Math.max(rings, use.until)
      }
      return { last, rings }
    })
    // After the stretch: the next note written for each letter's strings, and any glissando on the way to it
    const written = found.uses
      .map((list, letter) => ({ letter, use: list.find(use => use.moment > hi && !use.swept) }))
      .filter((next): next is { letter: number; use: Use } => next.use !== undefined)
    const furthest = written.reduce((most, next) => Math.max(most, next.use.moment), hi)
    const after: Array<{ letter: number; use: Use } | number> = [...written]
    for (const moment of sweeps) if (moment > hi && moment <= furthest) after.push(moment)
    const momentOf = (next: { letter: number; use: Use } | number) => (typeof next === 'number' ? next + 0.5 : next.use.moment)
    after.sort((x, y) => momentOf(x) - momentOf(y))
    const feet = [-Infinity, -Infinity]
    for (const made of found.changes) {
      if (made.toMoment >= lo) continue
      const foot = FOOT_OF[LETTERS.indexOf(made.letter)]
      feet[foot] = Math.max(feet[foot], made.done)
    }

    const lastDigit = new Int8Array(7)
    const lastMoment = new Int32Array(7)
    const lastTime = new Float64Array(7)
    const rings = new Float64Array(7)
    const sounding = new Float64Array(7)
    /** What one way of choosing the strings costs, or Infinity if a string would have to sound two notes at once. */
    const costOf = (mask: number): number => {
      for (let letter = 0; letter < 7; letter++) {
        const { last, rings: rung } = before[letter]
        lastDigit[letter] = last ? last.digit : -1
        lastMoment[letter] = last ? last.moment : -1
        lastTime[letter] = last ? times[last.moment] : 0
        rings[letter] = rung
        sounding[letter] = -Infinity
      }
      const jobs: Array<Array<{ release: number; deadline: number; key: number }>> = [[], []]
      let cost = 0
      /** A letter's strings are played: weigh the change, if this needs one. False if it cannot be. */
      const play = (letter: number, digit: number, moment: number, until: number): boolean => {
        if (lastMoment[letter] === moment) {
          if (lastDigit[letter] !== digit) return false
          if (until > sounding[letter]) sounding[letter] = until
          return true
        }
        if (sounding[letter] > rings[letter]) rings[letter] = sounding[letter]
        if (lastDigit[letter] >= 0 && lastDigit[letter] !== digit) {
          const now = times[moment]
          const gap = now - lastTime[letter]
          cost += 1
          if (gap >= minimumSeconds && gap < comfortableSeconds) cost += (tightCost * (comfortableSeconds - gap)) / tightSpan
          if (rings[letter] > moments[moment].time + EPS) cost += RING_COST
          // A pedal cannot move while a glissando is passing over the strings
          if (moments[moment].inSweep) cost += impossibleCost
          jobs[FOOT_OF[letter]].push({ release: lastTime[letter], deadline: now, key: letter })
        }
        lastDigit[letter] = digit
        lastMoment[letter] = moment
        lastTime[letter] = times[moment]
        sounding[letter] = until
        // Played on one of two crossed strings while the other is in use
        for (const [lower, upper] of CROSSINGS) {
          if (letter !== lower && letter !== upper) continue
          const other = letter === lower ? upper : lower
          if (lastDigit[lower] === 2 && lastDigit[upper] === 0 && lastTime[letter] - lastTime[other] <= CROSSED_REACH) cost += CROSSED_COST
        }
        return true
      }
      /** A glissando passes: every string that has been played is played again, as it stands. */
      const sweep = (moment: number) => {
        for (let letter = 0; letter < 7; letter++) {
          if (lastDigit[letter] >= 0 && lastMoment[letter] !== moment) play(letter, lastDigit[letter], moment, moments[moment].sweepEnds)
        }
      }
      for (const event of events) {
        if (typeof event === 'number') {
          sweep(event)
          continue
        }
        const letter = event.choice < 0 ? event.string : options_[event.choice][(mask >> event.choice) & 1]
        if (!play(letter, digitFor(letter, event.pc), event.moment, event.until)) return Infinity
        if (event.written >= 0 ? letter !== event.written : letter !== USUAL_STRING[event.pc]) cost += event.written >= 0 ? respellCost : unusualCost
      }
      for (const next of after) {
        if (typeof next === 'number') sweep(next)
        else play(next.letter, next.use.digit, next.use.moment, next.use.until)
      }
      // A change with no time for it, or more than a foot can do. Taken in the order they are needed
      // first, which is quick; only if that fails is every order the foot might take them in tried.
      for (const foot of [0, 1]) {
        let free = feet[foot]
        let key = -1
        let missed = 0
        let hopeless = 0 // changes with no time for them whatever order they are taken in
        for (const job of jobs[foot]) {
          const finish = Math.max(job.release + minimumSeconds, free + (job.key === key ? minimumSeconds : footSeconds))
          if (finish > job.deadline + EPS) missed++
          if (job.release + minimumSeconds > job.deadline + EPS) hopeless++
          free = Math.max(free, Math.min(finish, job.deadline))
          key = job.key
        }
        if (missed > hopeless) {
          missed = 0
          for (const late of schedule(jobs[foot], minimumSeconds, footSeconds, feet[foot]).late) if (late) missed++
        }
        cost += missed * impossibleCost
      }
      return cost
    }

    let best = current
    let least = costOf(current)
    for (let mask = 0; mask < 1 << options_.length; mask++) {
      const cost = costOf(mask)
      if (cost < least - 1e-9) {
        least = cost
        best = mask
      }
    }
    if (best === current) return null

    const improved = assign.slice()
    for (const entry of entries) {
      if (entry.choice < 0) continue
      const letter = options_[entry.choice][(best >> entry.choice) & 1]
      if (letter === entry.string) continue
      if (improved[entry.moment] === assign[entry.moment]) improved[entry.moment] = assign[entry.moment].slice()
      improved[entry.moment][entry.index] = letter
    }
    return improved
  }

  if (!options.keepSpelling) {
    const tried = new Set<string>()
    for (let round = 0; round < ENHARMONIC_ROUNDS; round++) {
      // Not inside a stretch already known to be unplayable however it is spelled
      const change = derived.changes.find(found => unplayable(found) && !tried.has(keyOf(found)) && !inStretch(found.by))
      if (!change) break
      tried.add(keyOf(change))
      // Here a change that can be made is worth any amount of respelling. A quick
      // look first; the full search only if the change is still impossible after it.
      for (const most of [ENHARMONIC_FIRST_LOOK, ENHARMONIC_CHOICES]) {
        const improved = improveAround(derived, change, TIGHT_COST, 1000, most)
        const next = improved && derivePedalling(part, moments, improved, options)
        if (next && badness(next) < badness(derived)) derived = next
        if (!derived.changes.some(found => unplayable(found) && keyOf(found) === keyOf(change))) break
        if (!notExhausted.has(keyOf(change))) break
      }
    }
  }

  // ---- The stretches to report as a whole: those known beforehand, and any
  // other in which four changes or more still have no time within two seconds
  {
    // Changes with no time since the string was last played: a foot with too much to do is another matter
    const impossible = derived.changes.filter(change => change.verdict === 'too-fast')
    const at = impossible.map(change => secondsAt(part, change.by))
    for (let k = 0; k + RUN_CHANGES - 1 < impossible.length; k++) {
      const last = k + RUN_CHANGES - 1
      if (at[last] - at[k] > RUN_SECONDS) continue
      // It begins where the strings of the first of them were last played, if that was only a moment before
      const first = impossible[k]
      stretches.push([first.after ?? first.by, impossible[last].by])
    }
    mergeStretches()
  }
  for (const change of derived.changes) if (inStretch(change.by)) change.inRun = true

  // The pedalling is settled: say where each change and each respelling falls
  for (const change of derived.changes) change.where = describePosition(part, change.by)
  for (const respelling of [...derived.respellings, ...derived.doubles]) respelling.where = describePosition(part, respelling.at)

  // ---- Where a change is possible but hurried, the spelling is left alone:
  // a quick pedal is a harpist's daily bread. But if an enharmonic spelling
  // would take the hurry away, the composer may like to know: which note, and
  // what would still be hurried afterwards.
  const easier: Array<{ at: number; detail: string }> = []
  const easierSaid = new Set<string>()
  const count = (found: Derived, which: (change: PlannedChange) => boolean) => found.changes.filter(which).length
  for (const change of derived.changes.filter(found => found.verdict === 'tight' && !found.crowded && !found.duringGliss && !found.inRun).slice(0, ENHARMONIC_ROUNDS)) {
    const improved = improveAround(derived, change, EASIER_TIGHT_COST, 1000, ENHARMONIC_FIRST_LOOK)
    if (!improved) continue
    const next = derivePedalling(part, moments, improved, options)
    if (count(next, unplayable) > count(derived, unplayable) || count(next, hurried) >= count(derived, hurried)) continue
    const already = new Set(derived.respellings.map(respelling => respelling.note))
    const fresh = next.respellings.filter(respelling => !already.has(respelling.note))
    // The same spelling of the same note at the same place is said once
    const spellings = [...new Map(fresh.map(respelling => [`${respelling.at}|${respelling.writtenNote}|${respelling.playAs}`, respelling])).values()]
    // (Nor is anything said about a note inside a stretch that cannot be played anyway.)
    if (spellings.length === 0 || spellings.length > 3 || spellings.some(respelling => inStretch(respelling.at))) continue
    const [first, ...others] = spellings
    const also = others.map(other => `${other.at - first.at > EPS ? `${describePosition(part, other.at)}: ` : ''}${other.writtenNote} as ${other.playAs}`)
    const respelt = [`${first.writtenNote} as ${first.playAs}`, ...also].join(', ')
    // The same respelling may be found from several hurried changes: it is said once
    if (easierSaid.has(`${first.at}|${respelt}`)) continue
    easierSaid.add(`${first.at}|${respelt}`)
    // Which changes near by it takes the hurry out of, and which would still be hurried
    const near = (other: PlannedChange) => Math.abs(secondsAt(part, other.by) - secondsAt(part, change.by)) <= ENHARMONIC_REACH
    const nameAt = (other: PlannedChange) => `${noteName(other.letter, other.to, true)} at ${describePosition(part, other.by)}`
    const same = (a: PlannedChange, b: PlannedChange) => a.letter === b.letter && a.to === b.to && Math.abs(a.by - b.by) < EPS
    const still = next.changes.filter(other => hurried(other) && near(other))
    const relieved = derived.changes.filter(other => hurried(other) && near(other) && !still.some(left => same(left, other)))
    const few = (found: PlannedChange[]) =>
      found.length > 3 ? `${found.slice(0, 2).map(nameAt).join(', ')} and ${found.length - 2} more near by` : listed(found.map(nameAt))
    easier.push({
      at: first.at,
      detail: `${respelt}: no hurry then for ${few(relieved)}${still.length > 0 ? `; ${few(still)} would still be hurried` : ''}`
    })
  }

  const { changes, stringOf } = derived
  const changeSeconds = changes.map(change => secondsAt(part, change.by))

  // ---- Three or more hurried changes for one foot in quick succession. Each
  // is possible alone; a run of them leaves the foot no moment to come to rest.
  const hurriedRuns: Planned[][] = []
  for (const foot of ['left', 'right'] as const) {
    const mine = changes
      .map((change, index) => ({ change, seconds: changeSeconds[index] }))
      .filter(({ change }) => change.foot === foot && change.verdict === 'tight' && !unplayable(change) && !change.inRun)
    let run: Planned[] = []
    let reaches = -1 // the last of `mine` known to belong to the run in hand
    for (let k = 0; k < mine.length; k++) {
      const last = k + HURRIED_RUN_CHANGES - 1
      const close = last < mine.length && mine[last].seconds - mine[k].seconds <= HURRIED_RUN_SPAN * comfortableSeconds
      if (close) reaches = Math.max(reaches, last)
      if (k <= reaches) run.push(mine[k].change)
      if (k >= reaches && run.length > 0) {
        hurriedRuns.push(run)
        run = []
      }
    }
  }
  hurriedRuns.sort((a, b) => a[0].by - b[0].by)
  for (const run of hurriedRuns) for (const change of run) change.hurriedRun = true

  // Nothing is said about respelling inside a stretch that cannot be played anyway
  const respellings = derived.respellings.filter(respelling => !inStretch(respelling.at))
  const doubles = derived.doubles

  // The lowest C♯ moved to the other of the two strings with no pedal
  lowest.fixed.forEach((string, note) => {
    if (lowest.clashing.has(note) || !note.letter || !note.accidental || note.doubleAccidental) return
    const letter: Letter = string === C1_STRING ? 'C' : 'D'
    if (note.letter === letter) return
    const accidental = ACCIDENTALS[lowest.tuned[string - C1_STRING] ?? 1]
    respellings.push({
      at: note.start,
      where: describePosition(part, note.start),
      written: noteName(note.letter, note.accidental),
      playAs: noteName(letter, accidental),
      writtenNote: writtenPitch(note),
      playAsNote: pitchName(letter, accidental, note.midi),
      ...(note.spellingAssumed ? { assumed: true } : {}),
      note: part.notes.indexOf(note),
      letter,
      accidental
    })
  })

  for (const double of doubles) {
    report('note', 'double', `A double sharp or double flat is written. No harp string is spelled that way: write ${double.playAs}.`, double.at)
  }

  // ---- What is said of the changes
  const stretchChanges = stretches.map(([from, to]) => changes.filter(change => unplayable(change) && change.by >= from - EPS && change.by <= to + EPS).length)
  const runs: UnplayableRun[] = stretches.map(([from, to], index) => ({ from, to, where: describeSpan(part, from, to), changes: stretchChanges[index] }))
  for (const run of runs) {
    report(
      'problem', 'chromatic-run',
      `A passage that a harp cannot play as written: it asks for one pedal change after another with no time for any of them, as a fast chromatic run does. A harp has seven strings to the octave, one for each letter, and any other note is reached only by moving a pedal: so a quick run through neighbouring semitones, or a sudden change of every note in use, needs more pedals than there is time for. Write a glissando in a scale or chord the pedals can be set to, keep to the seven notes of one setting, give the passage to another instrument, or slow it until each pedal has its ${inSeconds(minimumSeconds)}.`,
      run.from, `${run.changes} pedal changes with no time for them`, run.to
    )
  }

  for (const run of hurriedRuns) {
    report(
      'problem', 'hurried-run',
      `The ${run[0].foot} foot has three or more hurried pedal changes one straight after another here: each has less than the ${inSeconds(comfortableSeconds)} that is comfortable at this pace, and the foot has no moment to settle between them. A harpist can make one such change; a run of them cannot be relied on. Respell so that the changes are shared between the feet, leave more time between them, or thin them out.`,
      run[0].by, run.map(change => noteName(change.letter, change.to, true)).join(', '), run[run.length - 1].by
    )
  }

  const otherStrings = assumed ? 'other choice of strings' : 'enharmonic spelling'
  for (const change of changes) {
    if (change.inRun) continue
    const name = noteName(change.letter, change.to, true)
    const since = change.afterGliss ? ', counted from the end of the glissando' : ''
    const time = change.seconds === null ? '' : `${name} ${withinTime(change.seconds)}${since}`
    if (change.duringGliss) {
      report(
        'problem', 'gliss-pedal',
        'A pedal would have to move while a glissando is under way. A glissando plays every string it crosses, so every pedal must be in place before it starts and stay there until it arrives: end the glissando on a note that its own setting holds, or leave a gap after it for the pedal.',
        change.by, name
      )
      continue
    }
    if (change.ringing) {
      report(
        'warning', 'ringing',
        'A note is written to last until after its pedal has to move. A pedal moved under a sounding string buzzes or bends the note: shorten the note, or ask for it to be damped.',
        change.by,
        `${change.held ?? noteName(change.letter, change.from, true)} still sounding`
      )
    }
    if (change.verdict === 'too-fast') {
      report(
        'problem', 'too-fast',
        options.keepSpelling
          ? `There is no time to move a pedal here, with the notes spelled as they are. An enharmonic spelling may get round it: turn off "Keep my spelling" to look for one. Otherwise leave a gap of at least ${inSeconds(options.minimumSeconds)} before the note, or change the notes.`
          : notExhausted.has(keyOf(change))
            ? `There is no time to move a pedal here, and no ${otherStrings} that avoids it was found, though not every one could be tried. At this pace a pedal change needs ${inSeconds(options.minimumSeconds)} at the very least: leave that much of a gap since the string was last played, or change the notes.`
            : `There is no time to move a pedal here, and no ${otherStrings} avoids it. At this pace a pedal change needs ${inSeconds(options.minimumSeconds)} at the very least: leave that much of a gap before the note, or change the notes.`,
        change.by, time
      )
    } else if (change.crowded) {
      report(
        'problem', 'crowded',
        `The ${change.foot} foot has several pedals to move here and cannot get to them all in time, in whatever order it takes them: at this pace it needs ${inSeconds(options.footSeconds)} to reach and move each. Free one of these strings sooner (the pedal can move once its string was last played), or thin out the changes.`,
        change.by, name
      )
    } else if (change.verdict === 'tight' && !change.hurriedRun) {
      report('warning', 'tight', `A pedal has to be changed quickly here: in less than the ${inSeconds(options.comfortableSeconds)} that is comfortable at this pace. Possible, but give the harpist nothing difficult to play at that moment.`, change.by, time)
    }
    if (change.cutShort) {
      report(
        'warning', 'cut-short',
        `A note is written to sound almost until its pedal has to be in a new position: once it is over there is less than the ${inSeconds(options.minimumSeconds)} a pedal needs at the very least. The time shown for the change counts from when the note is struck, so the harpist will have to stop the note early to make it: write the note shorter, or mark it to be damped.`,
        change.by,
        (change.silence ?? 0) < 0.005
          ? `${change.held ?? noteName(change.letter, change.from, true)} sounds right up to the ${name}`
          : `${change.held ?? noteName(change.letter, change.from, true)} stops only ${inTime(change.silence ?? 0)} before the ${name}`
      )
    }
  }

  for (const { at, detail } of easier) {
    report(
      'note', 'easier',
      assumed
        ? 'A pedal change near this note is hurried, and playing the note on the neighbouring string would take the hurry out of it: played as shown, the pedal can be moved in good time. The pedalling given keeps the plain name of the note, since the change is possible as it stands.'
        : 'A pedal change near this note is hurried, and an enharmonic spelling would take the hurry out of it: written as shown, the note is played on a neighbouring string and the pedal can be moved in good time. The pedalling given keeps your spelling, since the change is possible as it stands.',
      at, detail
    )
  }

  // ---- The chart: the opening setting, then a step wherever pedals are needed
  const steps: ChartStep[] = [{ at: moments[0].time, label: 'Start', setting: settingOf(derived.start), changes: [] }]
  for (const change of changes) {
    // One step for each beat in which pedals are needed
    let step = steps[steps.length - 1]
    const label = capitalise(change.where)
    if (steps.length === 1 || step.label !== label) {
      step = { at: change.by, label, setting: { ...step.setting }, changes: [] }
      steps.push(step)
    }
    step.setting[change.letter] = change.to
    step.changes.push(change)
  }
  markRepeatedSteps(part, steps, step =>
    step.changes.map(c => `${c.letter}${c.to}${c.verdict}${c.crowded}${c.ringing}${c.inRun}${c.hurriedRun}${c.duringGliss}${c.cutShort}`).join(' ')
  )

  // A note on paper is played once for each time through a repeat. What holds
  // every time is said once, without the time through; what holds only some
  // times says which.
  const everyRespelling = [...respellings, ...doubles]
  if (part.repeats === 'followed') {
    const asked = new Map<number, Set<string>>() // the note in the file -> the spellings its playings ask for
    const byNote = new Map(everyRespelling.map(respelling => [respelling.note, respelling]))
    part.notes.forEach((note, index) => {
      const key = note.source?.[0]
      if (key === undefined) return
      asked.set(key, (asked.get(key) ?? new Set<string>()).add(byNote.get(index)?.playAs ?? ''))
    })
    for (const respelling of everyRespelling) {
      const key = part.notes[respelling.note]?.source?.[0]
      const always = key === undefined || asked.get(key)!.size === 1
      respelling.where = describePosition(part, respelling.at, true, always ? false : 'all')
    }
  }

  // ---- Glissandi sound every string they cross, as the pedals stand
  for (const note of notes) {
    if (note.gliss !== 'start') continue
    let setting = steps[0].setting
    for (const step of steps) if (step.at <= note.start + EPS) setting = step.setting
    report(
      'note', 'glissando',
      'A glissando sounds every string between its two notes, as the pedals are set at that moment, not only the notes written. With the pedalling worked out here it would sound the setting shown. If that is not the scale or chord you want, write its pedal setting at the glissando: the Find tab gives the setting for any scale or chord.',
      note.start, settingToText(setting)
    )
  }

  // ---- What the hands can reach
  /** The string a note is played on, counted up from C0: seven to the octave. */
  const stringNumber = (note: ScoreNote): number | null => {
    const bottom = lowest.fixed.get(note)
    if (bottom !== undefined) return bottom
    const letter = stringOf.get(note)
    if (letter === undefined) return null
    // C♭ is played on the C string of the octave above the B it sounds as; B♯ likewise below
    const pc = note.midi % 12
    const shift = pc === pcOf(letter, 0) ? -1 : pc === pcOf(letter, 2) ? 1 : 0
    const octave = Math.floor((note.midi - shift - SEMITONE[letter]) / 12) - 1
    return octave * 7 + letter
  }
  // On many harps the top G is not joined to its pedal
  const top = { at: 0, pitches: new Set<string>() }
  checkPlaying({
    part,
    notes,
    limits: options,
    instrument: CONCERT_HARP,
    stringNumber,
    // D, G and A naturals can be sounded by one string only
    hasTwin: note => STRINGS_FOR[note.midi % 12].length > 1,
    // The neighbouring string can share a repeated note only if nothing wants it at another pitch meanwhile,
    // with time either side to set its pedal and put it back. One pedal moves that string in every octave.
    twin: (note, from, to) => {
      const letter = stringOf.get(note)
      const pc = note.midi % 12
      const other = STRINGS_FOR[pc].find(string => string !== letter)
      if (letter === undefined || other === undefined) return null
      const digit = digitFor(other, pc)
      for (const use of derived.uses[other]) {
        if (times[use.moment] < from - comfortableSeconds) continue
        if (times[use.moment] > to + comfortableSeconds) break
        if (use.digit !== digit) return null
      }
      return noteName(LETTERS[other], ACCIDENTALS[digit])
    },
    quiet: note => inStretch(note.start),
    report,
    onString: (note, string) => {
      if (string !== 53) return
      if (top.pitches.size === 0) top.at = note.start
      top.pitches.add(writtenPitch(note))
    }
  })

  // ---- The strings with no pedal
  for (const string of [C1_STRING, D1_STRING]) {
    const name = string === C1_STRING ? 'C1' : 'D1'
    const on = notes.filter(note => lowest.fixed.get(note) === string)
    if (on.length === 0) continue
    // By the names written. A note written for another string is named as this string has it,
    // with what was written beside it (unless that was only assumed, in a part read from a MIDI file)
    const letter: Letter = string === C1_STRING ? 'C' : 'D'
    const nameOn = (note: ScoreNote) => {
      if (note.letter === letter && !note.doubleAccidental) return writtenPitch(note)
      const here = pitchName(letter, ACCIDENTALS[digitFor(LETTERS.indexOf(letter), note.midi % 12)], note.midi)
      return note.letter && !note.spellingAssumed ? `${here} (written ${writtenPitch(note)})` : here
    }
    const asked = [...new Set(on.map(nameOn))]
    if (on.some(note => lowest.clashing.has(note))) {
      report(
        'problem', 'fixed-string',
        `The ${name} string is asked for ${listed(asked)}. The lowest C and D strings have no pedal: each is tuned by hand before the piece and cannot change during it, and no other string can take these notes. Keep to one of them, or move the others up an octave.`,
        on[0].start
      )
    } else {
      report('note', 'fixed-string', `The ${name} string is used, as ${asked[0]}. The lowest C and D strings have no pedal: say at the head of the part how it should be tuned.`, on[0].start)
    }
  }
  if (top.pitches.size > 1) {
    report(
      'warning', 'fixed-string',
      `The G7 string is asked for ${listed([...top.pitches])}. On many harps the top G has no pedal: it is tuned by hand before the piece and cannot change during it. Keep to one of them, or ask the harpist whether the top G of the instrument has a pedal.`,
      top.at
    )
  } else if (top.pitches.size === 1) {
    report('note', 'fixed-string', `The G7 string is used, as ${[...top.pitches][0]}. On many harps the top G has no pedal: say at the head of the part how it should be tuned.`, top.at)
  }

  return {
    steps,
    changes: changes.map(({ fromMoment: _from, toMoment: _to, ...change }) => change),
    respellings: [...respellings, ...doubles].sort((a, b) => a.at - b.at),
    issues: issues(),
    strings: part.notes.map(note => (Number.isFinite(note.midi) ? stringNumber(note) : null)),
    runs,
    noteCount: notes.length,
    barCount: part.writtenBars ?? part.bars.length,
    seconds: secondsAt(part, end)
  }
}
