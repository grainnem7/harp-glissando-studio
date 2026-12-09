import { ACCIDENTALS, Accidental, LETTERS, Letter, noteName } from '../theory/harp'
import { ScoreNote, ScorePart, describePosition, describeSpan, locate, ordinal, secondsAt } from './types'

/**
 * What the two hands can play, whatever the pedals or levers are doing. These
 * are the things harpists most often find wrong in composers' parts: too many
 * notes for four fingers, stretches past a tenth, one string repeated too
 * fast, the right hand sent down to the wire strings.
 *
 * On two staves, the upper is taken as the right hand and the lower as the
 * left. A part on one staff does not say which hand plays what: there every
 * way of dividing a chord between the hands is tried, the lowest notes to the
 * left hand and the rest to the right, and something is said only when none
 * of them leaves each hand with notes it can reach.
 */

export type Severity = 'problem' | 'warning' | 'note'

export interface Issue {
  severity: Severity
  kind: string
  message: string
  /**
   * Where it happens; several places when the same thing recurs. `until` is
   * given when the finding is about a stretch of the part and not one moment.
   */
  places: Array<{ at: number; where: string; until?: number }>
}

export const PC_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

export type Report = (severity: Severity, kind: string, message: string, at: number, detail?: string, until?: number) => void

/** A note by the name the composer gave it, or failing that a plain one. */
export const writtenName = (note: ScoreNote): string =>
  note.letter && note.accidental && !note.doubleAccidental ? noteName(note.letter, note.accidental) : PC_NAMES[note.midi % 12]

const LETTER_SEMITONE = [0, 2, 4, 5, 7, 9, 11]

/**
 * A note with its octave, as it is written: "F♯4". The octave goes with the
 * letter, so C♭4 is the note that sounds as B3, and B♯3 the one that sounds as C4.
 */
export const pitchName = (letter: Letter, accidental: Accidental, midi: number): string => {
  const natural = midi - (ACCIDENTALS.indexOf(accidental) - 1) - LETTER_SEMITONE[LETTERS.indexOf(letter)]
  return `${noteName(letter, accidental)}${Math.floor(natural / 12) - 1}`
}

/** A note by the name the composer gave it, with its octave ("E♭3"), or failing that a plain one. */
export const writtenPitch = (note: ScoreNote): string =>
  note.letter && note.accidental && !note.doubleAccidental
    ? pitchName(note.letter, note.accidental, note.midi)
    : `${PC_NAMES[note.midi % 12]}${Math.floor(note.midi / 12) - 1}`

/**
 * Collects remarks about a part. The same remark made in several places
 * becomes one issue with a list of places; `detail` says what is particular
 * to each place.
 */
export function createReport(part: ScorePart): { report: Report; issues: () => Issue[] } {
  const found = new Map<string, Issue>()
  const said = new Set<string>()
  const report: Report = (severity, kind, message, at, detail, until) => {
    const key = `${kind}|${message}`
    const issue = found.get(key) ?? { severity, kind, message, places: [] }
    const suffix = detail ? ` (${detail})` : ''
    // The same thing at the same place on paper is said once, however many
    // times a repeat goes through it; what differs the second time is said again
    // (By the bar in the file and the beat, not by the bar's number: two movements may both have a bar 1)
    const { bar, beat } = locate(part, at)
    const onPaper = `${key}|${part.bars[bar]?.written ?? bar}:${beat}${suffix}`
    if (!said.has(onPaper)) {
      said.add(onPaper)
      if (until === undefined) issue.places.push({ at, where: `${describePosition(part, at)}${suffix}` })
      else issue.places.push({ at, where: `${describeSpan(part, at, until)}${suffix}`, until })
    }
    if (issue.places.length > 0) found.set(key, issue)
  }
  const order: Record<Severity, number> = { problem: 0, warning: 1, note: 2 }
  const issues = () =>
    [...found.values()].sort((a, b) => order[a.severity] - order[b.severity] || a.places[0].at - b.places[0].at)
  return { report, issues }
}

export interface PlayingLimits {
  /** Widest stretch for one hand, in strings (9 = a tenth). */
  maxSpan: number
  /** Most notes one hand can play at once. */
  maxNotesPerHand: number
  /** Re-striking one string faster than this (seconds) is called too fast to repeat. */
  repeatSeconds: number
}

export interface Instrument {
  /** Lowest and highest MIDI notes the instrument can sound. */
  lowest: number
  highest: number
  /** What to say when a note is outside them. */
  tooLow: string
  tooHigh: string
  /** The right hand does not comfortably play below this MIDI note; null to skip the check. */
  rightHandLowest: number | null
  /** Written MIDI range in which harmonics speak reliably. */
  harmonics: [number, number]
}

interface PlayingCheck {
  part: ScorePart
  notes: ScoreNote[]
  limits: PlayingLimits
  instrument: Instrument
  /** The string a note is played on, counted up from C0 with seven to the octave; null if it cannot be played. */
  stringNumber: (note: ScoreNote) => number | null
  /** Whether another string could sound this note's pitch, to share fast repetitions. */
  hasTwin: (note: ScoreNote) => boolean
  /**
   * The name that other string would have, tuned to this note's pitch ("D♯"
   * for an E♭), if it is free to be tuned so between two times (in seconds):
   * null if it is wanted at another pitch there. Without this, `hasTwin` decides.
   */
  twin?: (note: ScoreNote, from: number, to: number) => string | null
  /** Notes about which nothing should be said on repetition: they lie in a stretch already reported as unplayable. */
  quiet?: (note: ScoreNote) => boolean
  report: Report
  /** Called for every note with the string it is played on. */
  onString?: (note: ScoreNote, string: number) => void
}

const EPS = 1e-6

export function checkPlaying({ part, notes, limits, instrument, stringNumber, hasTwin, twin, quiet, report, onString }: PlayingCheck) {
  // How many staves the part is written on: as the file says, or failing that as far as its notes say
  let staves = part.staves ?? 0
  for (const note of notes) if ((note.staff ?? 0) > staves) staves = note.staff ?? 0
  const twoStaves = staves >= 2
  // On a single staff no note says which hand plays it, whatever staff number it carries
  const oneStaff = part.staves === 1 && !twoStaves
  /** What a staff is called: upper and lower of two; top, middle and bottom of three; by number beyond that. */
  const staffName = (staff: number): string =>
    staves <= 2 ? (staff === 1 ? 'upper staff' : 'lower staff') : staves === 3 ? ['top staff', 'middle staff', 'bottom staff'][staff - 1] : `${ordinal(staff)} staff`

  if (staves > 2) {
    report(
      'note', 'staves',
      `This part is written on ${staves} staves. A harpist has two hands, and the file does not say which of them plays each staff: every staff has been checked as if one hand played all of it, and the right hand is taken to play the ${staffName(1)} only. Look over how the notes are shared between the hands, or write the part on two staves, the right hand above and the left below.`,
      notes.find(note => (note.staff ?? 0) > 2)?.start ?? 0
    )
  }

  /** The widest stretch among some strings, lowest first: from the first to the last. */
  const stretch = (strings: number[], from: number, to: number) => (to - from > 1 ? strings[to - 1] - strings[from] : 0)
  /**
   * Notes with no hand given, shared between two hands in every way: the
   * lowest so many to the left hand, the rest to the right. Whether any way
   * leaves each hand within its limits, and failing that the least that one
   * hand would have to stretch (in strings), whichever way they are divided.
   */
  const shareOut = (chord: ScoreNote[]): { fits: boolean; least: number } => {
    const strings: number[] = []
    for (const note of chord) {
      const string = stringNumber(note)
      if (string !== null) strings.push(string)
    }
    strings.sort((a, b) => a - b)
    let least = Infinity
    for (let left = 0; left <= strings.length; left++) {
      if (left > limits.maxNotesPerHand || strings.length - left > limits.maxNotesPerHand) continue
      least = Math.min(least, Math.max(stretch(strings, 0, left), stretch(strings, left, strings.length)))
    }
    return { fits: least <= limits.maxSpan, least }
  }

  if (part.repeats === 'unclear') {
    report(
      'note', 'repeats',
      'This part has repeats or jumps that could not be followed from the file. It has been read straight through, once, so going back is not checked: make sure the harp is set at the end of each repeat as it was at the bar the music returns to, or that there is time to reset it.',
      part.bars.find(bar => bar.marks)?.start ?? 0
    )
  }

  // ---- Chords: how many notes, and how wide
  let i = 0
  while (i < notes.length) {
    const start = notes[i].start
    const chord: ScoreNote[] = []
    while (i < notes.length && notes[i].start - start < EPS) {
      if (!notes[i].grace) chord.push(notes[i])
      i++
    }
    if (chord.length === 0) continue
    // By staff: each staff is one hand. On one staff, or for a note that names no staff, the hand is not known (0)
    const hands = new Map<number, ScoreNote[]>()
    for (const note of chord) {
      const staff = oneStaff ? 0 : note.staff ?? 0
      const hand = hands.get(staff)
      if (hand) hand.push(note)
      else hands.set(staff, [note])
    }

    if (chord.length > limits.maxNotesPerHand * 2) {
      report('problem', 'too-many', `${chord.length} notes at once. A harpist plays with eight fingers, four on each hand: the little fingers are not used.`, start)
    }
    for (const [staff, hand] of hands) {
      if (staff === 0) {
        // No hand is given: is there any way of sharing these notes between two?
        if (hand.length < 2 || chord.length > limits.maxNotesPerHand * 2) continue
        const { fits, least } = shareOut(hand)
        if (fits || !Number.isFinite(least)) continue
        const names = [...hand].sort((a, b) => a.midi - b.midi).map(writtenPitch).join(' ')
        report(
          'problem', 'hand-split',
          `These notes cannot be shared between two hands: however they are divided, one hand would have to stretch further than a tenth. The part is ${part.snap ? 'in one track' : 'written on one staff'}, which does not say which hand plays what, so every way of dividing them was tried: the lowest notes to the left hand and the rest to the right, with four notes in a hand at most. Bring the notes closer together, leave some out, or write the chord spread out as an arpeggio.`,
          start, `${names}: ${least + 1} strings for one hand at the least`
        )
        continue
      }
      const handName = staffName(staff)
      if (hand.length > limits.maxNotesPerHand && chord.length <= limits.maxNotesPerHand * 2) {
        report(
          'warning', 'hand-notes',
          `${hand.length} notes on the ${handName}. One hand plays four at most (the little finger is not used), so the other hand has to take some.`,
          start
        )
      }
      if (hand.length > 1 && hand.length <= limits.maxNotesPerHand) {
        let lowest = Infinity
        let highest = -Infinity
        for (const note of hand) {
          const string = stringNumber(note)
          if (string === null) continue
          lowest = Math.min(lowest, string)
          highest = Math.max(highest, string)
        }
        const span = highest - lowest
        if (span > limits.maxSpan) {
          report(
            'warning', 'span',
            `A stretch of ${span + 1} strings on the ${handName}. One hand reaches a tenth at most, and an octave is more comfortable: divide this between the hands or spread it.`,
            start
          )
        }
      }
    }
  }

  // ---- Range, register, harmonics, and one string repeated too fast
  const struck = new Map<number, Array<{ note: ScoreNote; time: number }>>() // string -> each time it is plucked
  for (const note of notes) {
    if (note.midi < instrument.lowest) report('problem', 'range', instrument.tooLow, note.start, writtenName(note))
    else if (note.midi > instrument.highest) report('problem', 'range', instrument.tooHigh, note.start, writtenName(note))

    if (twoStaves && note.staff === 1 && instrument.rightHandLowest !== null && note.midi < instrument.rightHandLowest) {
      report('warning', 'right-hand-low', `The ${staffName(1)} goes below G2. The right hand does not comfortably reach the wire strings at the bottom of the harp: give these notes to the left hand.`, note.start)
    }
    if (note.harmonic && (note.midi < instrument.harmonics[0] || note.midi > instrument.harmonics[1])) {
      report(
        'warning', 'harmonic-range',
        'A harmonic outside about C3 to G5 as written. Harmonics speak reliably only in the middle of the harp; lower they are dull, higher the string is too short. Write it as an ordinary note, or move it into that range.',
        note.start, writtenPitch(note)
      )
    }

    const string = stringNumber(note)
    if (string === null) continue
    onString?.(note, string)

    if (!note.grace) {
      const plucks = struck.get(string)
      const pluck = { note, time: secondsAt(part, note.start) }
      if (plucks) plucks.push(pluck)
      else struck.set(string, [pluck])
    }
  }

  // ---- One string plucked three times or more in quick succession. A second
  // string can share the work only if it is free to be tuned to the same pitch
  // for as long as the repetition lasts.
  const repeated: Array<{ note: ScoreNote; other: string | null }> = []
  for (const plucks of struck.values()) {
    let first = 0
    for (let i = 1; i <= plucks.length; i++) {
      const gap = i < plucks.length ? plucks[i].time - plucks[i - 1].time : Infinity
      if (gap < limits.repeatSeconds && gap > EPS) continue
      // The run of quick plucks that ends here; it is reported at its third note
      if (i - first >= 3 && !quiet?.(plucks[first + 2].note)) {
        const { note } = plucks[first + 2]
        const other = twin ? twin(note, plucks[first].time, plucks[i - 1].time) : hasTwin(note) ? '' : null
        repeated.push({ note, other })
      }
      first = i
    }
  }
  repeated.sort((a, b) => a.note.start - b.note.start)
  for (const { note, other } of repeated) {
    report(
      'warning', 'repeated',
      other !== null
        ? 'One string is repeated very quickly, which buzzes and deadens it. Tune the neighbouring string to the same pitch and alternate between the two.'
        : 'One string is repeated very quickly, which buzzes and deadens it. No second string can share the work here: alternate the hands, or slow the repetition.',
      note.start, other ? `${writtenName(note)} with ${other}` : writtenName(note)
    )
  }
}
