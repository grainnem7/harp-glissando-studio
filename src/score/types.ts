import { Accidental, Letter } from '../theory/harp'

/**
 * A harp part read from a file (MusicXML or MIDI), reduced to what matters for
 * working out whether it can be played: which notes, when, for how long, in
 * which hand, and how the composer spelled them.
 */

export interface ScoreNote {
  /** Start, in quarter notes from the beginning of the part. */
  start: number
  /** Notated length in quarter notes (0 for a grace note). */
  duration: number
  /** MIDI note number of the pitch as written. */
  midi: number
  /** How the composer spelled it, when the file says (MusicXML does, MIDI does not). */
  letter?: Letter
  accidental?: Accidental
  /**
   * True when the spelling was not in the file but assumed (a MIDI file gives
   * only the keys pressed): the name the key signature or plain usage gives
   * the note. Advice then says how to play the note, not how to rewrite it.
   */
  spellingAssumed?: boolean
  /** A double sharp or double flat as written: no harp string can be spelled that way. */
  doubleAccidental?: boolean
  /** 1 = upper staff (usually the right hand), 2 = lower staff (left hand), when the file says. */
  staff?: number
  /** Index into the part's bars. */
  bar: number
  grace?: boolean
  harmonic?: boolean
  /** The note a glissando line starts from or arrives at. */
  gliss?: 'start' | 'stop'
  /**
   * Which <note> elements of the part hold this note, counting pitched notes in
   * the order they appear in the file (more than one when it is tied). Used to
   * write a corrected copy of the file.
   */
  source?: number[]
}

/** Repeat signs, endings and jumps written at a bar. */
export interface BarMarks {
  /** A repeat begins with this bar. */
  repeatStart?: boolean
  /** A repeat ends with this bar: how many times the passage is played in all. */
  repeatEnd?: number
  /**
   * The bar lies under an ending bracket: the times through on which it is
   * played. Every bar under one bracket holds the same array.
   */
  ending?: number[]
  /** The sign a dal segno returns to, and the place a coda begins. */
  segno?: boolean
  coda?: boolean
  /** After this bar: back to the beginning, back to the sign. */
  dacapo?: boolean
  dalsegno?: boolean
  /** After this bar, once the music has gone back: on to the coda, or stop. */
  tocoda?: boolean
  fine?: boolean
}

export interface ScoreBar {
  /** The bar number as printed, e.g. "12" or "12a". */
  number: string
  /** Start, in quarter notes from the beginning. */
  start: number
  /** Length in quarter notes. */
  length: number
  /** Length of one beat in quarter notes, from the time signature. */
  beat: number
  /** A rehearsal mark at this bar, if there is one. */
  rehearsal?: string
  marks?: BarMarks
  /**
   * Once repeats have been followed, a bar of the file can be played more than
   * once: which bar of the file this is, counting from 0, and which time
   * through it (counting from 1, given only for bars played more than once).
   */
  written?: number
  pass?: number
}

export interface TempoChange {
  /** Position in quarter notes. */
  at: number
  /** Quarter notes per minute. */
  bpm: number
}

export interface ScorePart {
  name: string
  /** Which <part> of the file this is, counting from 0. */
  index: number
  /** True when the part is written on two staves, so the hands can be told apart. */
  twoStaves: boolean
  /**
   * How many staves the part is written on, when the file says. On one staff
   * nothing says which hand plays a note: the hands are then checked by trying
   * every way of dividing a chord between them.
   */
  staves?: number
  bars: ScoreBar[]
  notes: ScoreNote[]
  tempos: TempoChange[]
  /** True when the file gave no tempo and 120 was assumed. */
  tempoAssumed: boolean
  /**
   * Set when the part has repeat signs, endings or jumps (da capo, dal segno,
   * coda). 'followed': bars and notes are in the order they are played, so a
   * repeated bar appears once for each time through. 'unclear': the signs
   * could not be made sense of, and the part is as written, played once.
   */
  repeats?: 'followed' | 'unclear'
  /** How many bars the part has on paper, when following repeats made it longer. */
  writtenBars?: number
  /**
   * Set for a part that was played in, not written (a MIDI file): its notes
   * fall a little before or after the beat, so places are named to the nearest
   * multiple of this many quarter notes, and overlaps too short to be meant
   * are not taken as one note sounding into the next.
   */
  snap?: number
}

export interface ParsedScore {
  title: string
  parts: ScorePart[]
  /** Where the notes came from: MusicXML carries spelling and staves, MIDI only pitches. */
  format: 'musicxml' | 'midi'
  /**
   * Things about the file the composer should know before trusting what is
   * said of it, in plain sentences: that the file stops short, for one.
   */
  warnings?: string[]
}

export const DEFAULT_TEMPO = 120
/**
 * The slowest and fastest tempo a file is believed about, in beats a minute.
 * Outside them a tempo is a slip of the hand or a damaged file: it is taken
 * as not given, and the composer is asked.
 */
export const SLOWEST_TEMPO = 10
export const FASTEST_TEMPO = 600
export const believableTempo = (perMinute: number): boolean => Number.isFinite(perMinute) && perMinute >= SLOWEST_TEMPO && perMinute <= FASTEST_TEMPO

/**
 * The longest part that is checked, in bars and in notes, counted as the part
 * is played (a repeated bar once for each time through). No harp part comes
 * near either: a part beyond them is a damaged file, or a repeat sign that
 * says to play a passage hundreds of times, and checking it would take minutes.
 */
export const MOST_BARS = 20000
export const MOST_NOTES = 50000

/** Why a part is too long to be checked, in a sentence for the composer; null if it is not. */
export function tooLongToCheck(part: Pick<ScorePart, 'name' | 'bars' | 'notes' | 'repeats' | 'writtenBars'>): string | null {
  if (part.bars.length <= MOST_BARS && part.notes.length <= MOST_NOTES) return null
  const count = (n: number) => n.toLocaleString('en-GB')
  const repeated = part.repeats === 'followed' && part.writtenBars !== undefined
  const size = `${count(part.notes.length)} notes in ${count(part.bars.length)} bars`
  return repeated
    ? `The part "${part.name}" runs to ${size} once its repeats are played (it is ${count(part.writtenBars!)} bars on paper). That is more than any harp part has, and more than can be checked: the most is ${count(MOST_NOTES)} notes or ${count(MOST_BARS)} bars. Look for a repeat sign in the file that says to play a passage hundreds of times.`
    : `The part "${part.name}" runs to ${size}. That is more than any harp part has, and more than can be checked: the most is ${count(MOST_NOTES)} notes or ${count(MOST_BARS)} bars.`
}

/** Seconds elapsed at a position, following the part's tempo changes. */
export function secondsAt(part: Pick<ScorePart, 'tempos'>, position: number): number {
  let seconds = 0
  let at = 0
  let bpm = DEFAULT_TEMPO
  for (const change of part.tempos) {
    if (change.at >= position) break
    if (change.at > at) {
      seconds += ((change.at - at) * 60) / bpm
      at = change.at
    }
    bpm = change.bpm
  }
  return seconds + ((position - at) * 60) / bpm
}

/** The reverse of secondsAt: the position reached a number of seconds after the beginning. */
export function positionAt(part: Pick<ScorePart, 'tempos'>, seconds: number): number {
  let elapsed = 0
  let at = 0
  let bpm = DEFAULT_TEMPO
  for (const change of part.tempos) {
    if (change.at > at) {
      const reached = elapsed + ((change.at - at) * 60) / bpm
      if (reached >= seconds) break
      elapsed = reached
      at = change.at
    }
    bpm = change.bpm
  }
  return at + ((seconds - elapsed) * bpm) / 60
}

/** What is needed of a part to name a place in it. */
type Placed = Pick<ScorePart, 'bars'> & Pick<Partial<ScorePart>, 'snap'>

/**
 * Where a position falls: its bar (index) and beat within the bar, counting
 * from 1. In a part that was played in, a note a moment ahead of the barline
 * belongs to the bar after it: the position is taken to the nearest semiquaver.
 */
export function locate(part: Placed, position: number): { bar: number; beat: number } {
  if (part.snap) position = Math.round(position / part.snap) * part.snap
  // The last bar that starts at or before the position
  let low = 0
  let high = part.bars.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (part.bars[middle].start <= position + 1e-6) low = middle
    else high = middle - 1
  }
  const bar = low
  const b = part.bars[bar]
  const beat = b ? Math.floor((position - b.start) / b.beat + 1e-6) + 1 : 1
  return { bar, beat: Math.max(1, beat) }
}

/** "0.25 s", "1.4 s", "12 s": two places under a second, where a hundredth matters; "no time" where it comes to nothing. */
export const inTime = (seconds: number): string =>
  seconds < 0.005 ? 'no time' : `${seconds >= 10 ? Math.round(seconds) : seconds < 1 ? Number(seconds.toFixed(2)) : seconds.toFixed(1)} s`

/** How long there is for a change, to follow its name: "in 0.25 s", or "at once" where there is no time at all. */
export const withinTime = (seconds: number): string => (seconds < 0.005 ? 'at once' : `in ${inTime(seconds)}`)

/** "1st", "2nd", "3rd", "11th", "21st". */
export const ordinal = (n: number) => {
  const teens = n % 100 >= 11 && n % 100 <= 13
  return `${n}${teens ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

/** The bar a position falls in. */
export const barAt = (part: Placed, position: number): ScoreBar | undefined => part.bars[locate(part, position).bar]

/**
 * What a bar is called, to follow the word "bar": its printed number. A
 * number that an earlier bar of the part has already (a second movement
 * starting again from 1), or no number at all, would not find the bar: then
 * its place in the part is given as well, "3 (the 9th bar)".
 */
export function barName(part: Pick<ScorePart, 'bars'>, index: number): string {
  if (!part.bars[index]) return String(index + 1)
  let names = barNames.get(part.bars)
  if (!names || names.length !== part.bars.length) barNames.set(part.bars, (names = nameBars(part.bars)))
  return names[index]
}

/** The names of a part's bars, worked out once for all of them: a long part asks for them a great many times. */
const barNames = new WeakMap<ScoreBar[], string[]>()
function nameBars(bars: ScoreBar[]): string[] {
  // For each number met so far: the bar on paper that first had it, and whether another has had it since
  const first = new Map<string, number>()
  const shared = new Set<string>()
  return bars.map((bar, index) => {
    // Which bar this is on paper: a repeated bar is the same bar each time through
    const onPaper = bar.written ?? index
    const number = (bar.number ?? '').trim()
    if (number === '') return `with no number (the ${ordinal(onPaper + 1)} bar)`
    const earlier = first.get(number)
    const usedBefore = shared.has(number) || (earlier !== undefined && earlier !== onPaper)
    if (earlier === undefined) first.set(number, onPaper)
    else if (earlier !== onPaper) shared.add(number)
    return usedBefore ? `${number} (the ${ordinal(onPaper + 1)} bar)` : number
  })
}

/**
 * "bar 12" or "bar 12, beat 3", as a player would say it; in a repeated bar
 * after the first time through, "bar 12, beat 3, 2nd time". `withPass` false
 * leaves the time through out, to tell whether two places are the same on
 * paper; 'all' gives it the first time through as well ("bar 12, 1st time"),
 * for something true of one time and not the others.
 */
export function describePosition(part: Placed, position: number, withBeat = true, withPass: boolean | 'all' = true): string {
  const { bar, beat } = locate(part, position)
  const found = part.bars[bar]
  const number = barName(part, bar)
  const pass = withPass && found?.pass && (found.pass > 1 || withPass === 'all') ? `, ${ordinal(found.pass)} time` : ''
  return `${withBeat && beat > 1 ? `bar ${number}, beat ${beat}` : `bar ${number}`}${pass}`
}

/** A stretch of the part: "bars 9 to 10", or the place it begins when it lies within one bar. */
export function describeSpan(part: Placed, from: number, to: number): string {
  const first = locate(part, from).bar
  const last = locate(part, to).bar
  if (first === last) return describePosition(part, from)
  const pass = part.bars[first]?.pass
  return `bars ${barName(part, first)} to ${barName(part, last)}${pass && pass > 1 ? `, ${ordinal(pass)} time` : ''}`
}

/**
 * Marks the steps of a chart that only do again what was done at the same
 * place on an earlier time through a repeat, so that they need not be spelled
 * out twice. `sameAs` gives what a step does, in a form that can be compared.
 */
export function markRepeatedSteps<Step extends { at: number; bar?: string; pass?: number; again?: boolean }>(
  part: Placed,
  steps: Step[],
  sameAs: (step: Step) => string
) {
  const done = new Set<string>()
  for (const step of steps.slice(1)) {
    const index = locate(part, step.at).bar
    const bar = part.bars[index]
    step.bar = bar ? barName(part, index) : undefined
    step.pass = bar?.pass
    const key = `${describePosition(part, step.at, true, false)}|${sameAs(step)}`
    step.again = done.has(key) && (bar?.pass ?? 1) > 1
    done.add(key)
  }
}

/**
 * The steps of a chart as they are best read: a run of steps that only repeat
 * an earlier time through becomes one group, to be summed up in a line.
 */
export function foldRepeatedSteps<Step extends { pass?: number; again?: boolean }>(steps: Step[]): Array<Step | Step[]> {
  const rows: Array<Step | Step[]> = []
  for (const step of steps) {
    const last = rows[rows.length - 1]
    if (step.again && Array.isArray(last) && last[0].pass === step.pass) last.push(step)
    else rows.push(step.again ? [step] : step)
  }
  return rows
}

/** "Bars 3 to 6, 2nd time", for a run of steps. */
export function describeRun(run: Array<{ bar?: string; pass?: number }>): string {
  const first = run[0]
  const last = run[run.length - 1]
  const bars = first.bar === last.bar ? `Bar ${first.bar}` : `Bars ${first.bar} to ${last.bar}`
  return first.pass ? `${bars}, ${ordinal(first.pass)} time` : bars
}
