import { ACCIDENTALS, Accidental, LETTERS, Letter, noteName } from '../theory/harp'
import { OpenTuning } from '../theory/levers'
import { LEVER_HARP_STRING_COUNT } from '../utils/musicTheory'
import { Issue, PlayingLimits, checkPlaying, createReport, pitchName, writtenName, writtenPitch } from './playing'
import { ScorePart, describePosition, inTime, locate, markRepeatedSteps, ordinal, positionAt, secondsAt, withinTime } from './types'
import { Job, Rest, schedule } from './schedule'
import type { Pin } from './analyse'

/**
 * Working out how a written part sits on a lever harp.
 *
 * Each string has its own lever and can sound two pitches: as tuned, or a
 * semitone higher. So every note either falls on a string in one of its two
 * positions or cannot be played at all in this tuning. Levers are flipped by
 * hand, normally the left, one at a time, so each flip needs a moment when
 * that string is not sounding and the hand is free: where the part has two
 * staves, a rest of the lower staff long enough for it, and a rest of its own
 * for every lever.
 *
 * The time a flip needs is a rule of thumb, as with pedals.
 */

export interface LeverOptions extends PlayingLimits {
  /** Seconds a lever flip comfortably takes, reaching up from the strings and back. */
  comfortableSeconds: number
  /** Flips with less than this are called too fast. */
  minimumSeconds: number
  /**
   * Strings chosen by hand: over each stretch, a note is taken on the string
   * named (where that string can sound it), and the levers are worked out round that.
   */
  pins?: Pin[]
}

export const DEFAULT_LEVER_OPTIONS: LeverOptions = {
  comfortableSeconds: 2,
  minimumSeconds: 1,
  maxSpan: 9,
  maxNotesPerHand: 4,
  repeatSeconds: 0.22
}

/** How quick a harpist is assumed to be with the levers. */
export const LEVER_PACES: Array<{ id: string; label: string; hint: string; options: Partial<LeverOptions> }> = [
  { id: 'cautious', label: 'Student', hint: 'For students and amateur players: 1.5 seconds a lever at the very least, 3 to be comfortable', options: { minimumSeconds: 1.5, comfortableSeconds: 3 } },
  { id: 'standard', label: 'Professional', hint: 'For a professional player: a second a lever at the very least, 2 to be comfortable', options: { minimumSeconds: 1, comfortableSeconds: 2 } },
  { id: 'quick', label: 'Virtuoso', hint: 'For a very quick player who has practised the passage: 0.6 seconds a lever at the very least, 1.2 to be comfortable', options: { minimumSeconds: 0.6, comfortableSeconds: 1.2 } }
]

export interface LeverFlip {
  /** Index of the string, 0 for the lowest. */
  string: number
  /** The string and what it becomes, e.g. "F4 to F♯". */
  name: string
  up: boolean
  /** When the new position is first needed, in quarter notes. */
  by: number
  where: string
  /** When the string was last played before the flip. */
  after: number
  /**
   * Seconds this lever really has: its share of the time between the two
   * playings of its string, when other levers have to be flipped in the same
   * stretch, and only as much of it as the lower staff leaves the hand free.
   */
  seconds: number
  /** Seconds between the two playings of the string, whatever else has to be done in them. */
  window?: number
  verdict: 'fine' | 'tight' | 'too-fast'
  /** True when the left hand has no rest of its own for it: the lower staff plays on, or its rests are taken by other levers. */
  handBusy: boolean
  /** True when there are more levers to flip around here than there is time for, however free the hand. */
  crowded?: boolean
  /** True when a note on this string is written to last beyond the flip. */
  ringing: boolean
  /** Seconds between the last note on this string stopping, as it is written, and the new position being needed. */
  silence?: number
  /** True when that is less than the least time a flip needs: the note has to be cut short or damped. */
  cutShort?: boolean
  /** The note in question, as written: "F3". */
  held?: string
  /**
   * When the hand begins the flip, in quarter notes: once the string was last
   * played and the levers before it are done, in a rest of the lower staff
   * where the part has two staves, and as near the place it is needed as the
   * bar before, if the hand is free then. The marking in the part belongs
   * here. Not given for a flip there is no time or no free hand for.
   */
  flipAt?: number
}

export interface LeverStepPlan {
  at: number
  label: string
  /** Lever up or down for every string, lowest first. */
  levers: boolean[]
  flips: LeverFlip[]
  /** What the bar is called, and which time through it when it is repeated. */
  bar?: string
  pass?: number
  /** True when this only does again what was done here on an earlier time through. */
  again?: boolean
}

export interface LeverAnalysis {
  steps: LeverStepPlan[]
  flips: LeverFlip[]
  issues: Issue[]
  /**
   * Notes played on a string other than the one written, by their place in
   * the part, with the string to write; and the two names with their octaves.
   */
  respellings: Array<{
    note: number
    letter: Letter
    accidental: Accidental
    writtenNote?: string
    playAsNote?: string
    assumed?: boolean
    /**
     * True when the same note on paper is played on its own string on another
     * time through a repeat: it cannot be rewritten, only marked (see `byTime`).
     */
    someTimes?: boolean
  }>
  /**
   * Notes on paper that are played on different strings on different times
   * through a repeat: where the note first falls, its place in the part, and
   * the instruction to write over it ("1st time play as D♯, 2nd time as written").
   */
  byTime?: Array<{ at: number; note: number; text: string }>
  /** The string each note of the part is played on, counted up from C0 with seven to the octave; null if none can. */
  strings: Array<number | null>
  noteCount: number
  barCount: number
  seconds: number
}

const SEMITONE = [0, 2, 4, 5, 7, 9, 11]
/** The letters in the order a key signature sharpens them; it flattens them in the reverse order. */
const SHARP_ORDER: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const EPS = 1e-6
/** How far either side of an impossible flip (in seconds) the notes are tried on their other strings. */
const ENHARMONIC_REACH = 2
/** The most notes with a choice of string that are tried in every combination: two to this power. */
const ENHARMONIC_CHOICES = 6
/** The most impossible flips in one part that are gone into like this, and the most hurried ones. */
const ENHARMONIC_ROUNDS = 24
/**
 * In a part that was played in (a MIDI file), one note overlapping the next
 * by less than this many seconds is the player's legato, not a note meant to
 * sound on.
 */
const OVERLAP_SECONDS = 0.1
/** The harp shown here: 34 strings, C2 up to A6. */
const FIRST_STRING = 14 // C2, counting strings from C0 with seven to the octave
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The MIDI note a string sounds, with its lever down or up. */
function stringPitch(string: number, open: OpenTuning, up: boolean): number {
  const letter = string % 7
  const octave = Math.floor(string / 7)
  const tuned = open[LETTERS[letter]] === 'flat' ? -1 : 0
  return 12 * (octave + 1) + SEMITONE[letter] + tuned + (up ? 1 : 0)
}

/** A flip as it is worked with: with the two notes it lies between, and their times in seconds. */
interface Flip extends LeverFlip {
  afterNote: number
  byNote: number
  from: number
  to: number
}

export function analyseLeverPart(part: ScorePart, open: OpenTuning, custom: Partial<LeverOptions> = {}): LeverAnalysis {
  const options = { ...DEFAULT_LEVER_OPTIONS, ...custom }
  const { minimumSeconds, comfortableSeconds } = options
  const notes = part.notes.filter(note => Number.isFinite(note.midi))
  const { report, issues } = createReport(part)
  const lastString = FIRST_STRING + LEVER_HARP_STRING_COUNT - 1
  const lowest = stringPitch(FIRST_STRING, open, false)
  const highest = stringPitch(lastString, open, true)

  // Every pitch a string can sound -> [string, lever up]
  const places = new Map<number, Array<[number, boolean]>>()
  for (let string = FIRST_STRING; string <= lastString; string++) {
    for (const up of [false, true]) {
      const midi = stringPitch(string, open, up)
      places.set(midi, [...(places.get(midi) ?? []), [string, up]])
    }
  }

  // When each note is struck and when it is written to stop, in seconds. In a
  // part that was played in, a note held a moment into the next is not meant
  // to sound on: for a lever moving under it, it is taken to stop a little sooner.
  const struck = notes.map(note => secondsAt(part, note.start))
  const stops = notes.map(note => secondsAt(part, note.start + note.duration))
  const rings = part.snap ? stops.map((stop, index) => Math.max(struck[index], stop - OVERLAP_SECONDS)) : stops

  // ---- Which string plays each note: for each, which of the places that can
  // sound it (0 or 1), or -1 if none can
  let chosen: Int8Array = new Int8Array(notes.length).fill(-1)
  const placeOf = (choice: Int8Array, index: number) => places.get(notes[index].midi)![choice[index]]
  {
    const last = new Map<number, boolean>() // the position each string was last played in
    notes.forEach((note, index) => {
      const either = places.get(note.midi)
      if (!either) {
        if (note.midi >= lowest && note.midi <= highest) {
          report(
            'problem', 'not-in-tuning',
            'Not a note this harp has, as it is tuned. Each string gives only its tuned pitch and the semitone above: change the note, or choose another tuning.',
            note.start, writtenName(note)
          )
        }
        return
      }
      // To begin with, the string of the letter the composer wrote (or, for a
      // MIDI file, the letter of the plain name assumed). Failing that, a
      // string already in the right position, then one not yet played, with
      // its lever down if possible.
      const written = note.letter ? LETTERS.indexOf(note.letter) : -1
      const rank = ([string, up]: [number, boolean]) => (!last.has(string) ? (up ? 2 : 1) : last.get(string) === up ? 0 : 3)
      let choice = either.findIndex(([string]) => string % 7 === written)
      if (choice < 0) choice = either.length > 1 && rank(either[1]) < rank(either[0]) ? 1 : 0
      chosen[index] = choice
      last.set(either[choice][0], either[choice][1])
    })
  }
  // Strings chosen by hand are taken as chosen, and are not gone into again below
  const pinned = new Set<number>()
  for (const pin of options.pins ?? []) {
    notes.forEach((note, index) => {
      if (note.start < pin.from - EPS || note.start >= pin.to - EPS || ((note.midi % 12) + 12) % 12 !== pin.pitchClass) return
      const choice = (places.get(note.midi) ?? []).findIndex(([string]) => string % 7 === LETTERS.indexOf(pin.letter))
      if (choice < 0) return
      chosen[index] = choice
      pinned.add(index)
    })
  }

  // ---- When the left hand is free. Levers are flipped by the left hand, which
  // plays the lower staff: it is free from one note of that staff to the next,
  // and a flip needs such a rest to itself, long enough for it.
  const lowerStaff = [...new Set(notes.flatMap((note, index) => (note.staff === 2 ? [struck[index]] : [])))].sort((a, b) => a - b)
  const twoStaves = lowerStaff.length > 0
  const opening = struck.length > 0 ? Math.min(struck[0], lowerStaff[0] ?? Infinity) : 0
  let rests: Rest[] | undefined
  if (twoStaves) {
    rests = [[opening, lowerStaff[0]]]
    for (let i = 1; i < lowerStaff.length; i++) rests.push([lowerStaff[i - 1], lowerStaff[i]])
    rests.push([lowerStaff[lowerStaff.length - 1], Infinity])
    rests = rests.filter(([from, to]) => to - from >= minimumSeconds - EPS)
  }
  /** How much of the time before a moment the hand has had free for a lever, counting from the start of the part. */
  const restBefore: number[] = []
  if (rests) {
    let sum = 0
    for (const [from, to] of rests) {
      restBefore.push(sum)
      sum += to - from
    }
  }
  const freeUntil = (time: number): number => {
    if (!rests) return time
    // The last rest that has begun by then
    let low = 0
    let high = rests.length - 1
    if (rests.length === 0 || rests[0][0] > time) return 0
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (rests[middle][0] <= time) low = middle
      else high = middle - 1
    }
    return restBefore[low] + Math.min(time, rests[low][1]) - rests[low][0]
  }

  // ---- The major keys the harp can be set to: for each, whether the lever of
  // each letter is up. A letter of the key must be as its string is tuned, or
  // a semitone above. Those with fewest levers up come first.
  const keys: boolean[][] = []
  for (let sharps = -7; sharps <= 7; sharps++) {
    // In a key signature the sharps come in the order F C G D A E B, and the flats in the reverse
    const raised = LETTERS.map(letter => {
      const place = SHARP_ORDER.indexOf(letter)
      const inKey = sharps > 0 && place < sharps ? 2 : sharps < 0 && 6 - place < -sharps ? 0 : 1
      return inKey - ACCIDENTALS.indexOf(open[letter])
    })
    if (raised.every(steps => steps === 0 || steps === 1)) keys.push(raised.map(steps => steps === 1))
  }
  keys.sort((a, b) => a.filter(Boolean).length - b.filter(Boolean).length)

  /** Whether a flip cannot be made: no time since the string was last played, or no time or no free hand among the others. */
  const impossible = (flip: LeverFlip) => flip.verdict === 'too-fast' || Boolean(flip.crowded) || flip.handBusy
  const hurried = (flip: LeverFlip) => flip.verdict === 'tight' || flip.ringing

  /** From the string that plays each note: how the levers start, and every flip with the time there is for it. */
  const layOut = (choice: Int8Array) => {
    // The notes on each string, in order
    const onString = new Map<number, number[]>()
    let offWritten = 0
    for (let index = 0; index < notes.length; index++) {
      if (choice[index] < 0) continue
      const [string] = placeOf(choice, index)
      const list = onString.get(string)
      if (list) list.push(index)
      else onString.set(string, [index])
      const letter = notes[index].letter
      if (letter && LETTERS.indexOf(letter) !== string % 7) offWritten++
    }

    const start = new Array<boolean>(LEVER_HARP_STRING_COUNT).fill(false)
    /** For each letter: how many notes are played before any lever of that letter moves, with the lever up and with it down. */
    const before = LETTERS.map(() => [0, 0])
    const flips: Flip[] = []
    for (const [string, list] of onString) {
      const index = string - FIRST_STRING
      start[index] = placeOf(choice, list[0])[1]
      let sounding = -Infinity // when the last note on this string stops, for a lever moving under it
      let ends = -Infinity // when the last of them is written to end, and which it is
      let held = list[0]
      let settled = true // no lever of this string has moved yet
      before[string % 7][start[index] ? 0 : 1]++
      for (let i = 1; i < list.length; i++) {
        const previous = list[i - 1]
        const note = list[i]
        sounding = Math.max(sounding, rings[previous])
        if (stops[previous] > ends) {
          ends = stops[previous]
          held = previous
        }
        const up = placeOf(choice, note)[1]
        if (up === placeOf(choice, previous)[1]) {
          if (settled) before[string % 7][up ? 0 : 1]++
          continue
        }
        settled = false
        const from = struck[previous]
        const to = struck[note]
        const ringing = sounding > to + EPS
        const silence = to - Math.max(ends, from)
        flips.push({
          string: index,
          name: '', // put into words once the levers are settled
          where: '',
          up,
          by: notes[note].start,
          after: notes[previous].start,
          seconds: to - from,
          window: to - from,
          verdict: 'fine',
          handBusy: false,
          crowded: false,
          ringing,
          silence,
          cutShort: !ringing && to - from >= minimumSeconds && silence < minimumSeconds - EPS,
          held: writtenPitch(notes[held]),
          afterNote: previous,
          byNote: note,
          from,
          to
        })
      }
    }
    flips.sort((a, b) => a.to - b.to || a.string - b.string)

    // A string the part never plays starts as the key of the opening has it:
    // the major key, of those the harp can be set to, that agrees with most of
    // the strings played before the first lever moves, as each is first
    // played. So the harp is set in a key, with here and there a string that
    // is not: a note raised at the outset in one octave does not raise the
    // others, and nor does a passage in another key later on. Keys that agree
    // with as many of those strings are told apart by the strings first played
    // later, and after that by which has fewest levers up. On a harp tuned so
    // that its levers give no major key, such a string goes the way most notes
    // of its letter are played before any lever of theirs moves.
    const firstFlip = flips.length > 0 ? flips[0].to : Infinity
    let key: boolean[] | undefined
    let most = -1
    for (const candidate of keys) {
      let agreeing = 0
      for (const [string, list] of onString) {
        // Far more for a string of the opening than for any number of later ones
        if (start[string - FIRST_STRING] === candidate[string % 7]) agreeing += struck[list[0]] < firstFlip - EPS ? 1000 : 1
      }
      if (agreeing > most) {
        most = agreeing
        key = candidate
      }
    }
    for (let index = 0; index < start.length; index++) {
      const string = index + FIRST_STRING
      if (!onString.has(string)) start[index] = key ? key[string % 7] : before[string % 7][0] > before[string % 7][1]
    }

    // One hand flips one lever at a time. Is there time for them all, taken in
    // whatever order works, and a rest of the lower staff for each?
    const jobs: Job[] = flips.map(flip => ({ release: flip.from, deadline: flip.to, key: flip.string }))
    const anyHand = schedule(jobs, minimumSeconds, minimumSeconds)
    const leftHand = rests ? schedule(jobs, minimumSeconds, minimumSeconds, -Infinity, rests) : anyHand

    // What each lever really has. Taken in the order the hand takes them, each
    // can begin once its string was last played and the one before it is done,
    // and must be done before its string is wanted and the next has to begin.
    // Where those spans overlap, the time is shared out evenly. All of it is
    // counted in time the hand is free. This is for the levers there is room
    // for: one there is no room for has what they leave.
    const order = leftHand.order.filter(flip => !leftHand.late[flip])
    const earliest: number[] = []
    const latest: number[] = []
    order.forEach((flip, k) => {
      earliest[k] = Math.max(freeUntil(flips[flip].from), k > 0 ? earliest[k - 1] : -Infinity)
    })
    for (let k = order.length - 1; k >= 0; k--) {
      latest[k] = Math.min(freeUntil(flips[order[k]].to), k < order.length - 1 ? latest[k + 1] : Infinity)
    }
    for (let k = 0; k < order.length; ) {
      let last = k
      while (last + 1 < order.length && earliest[last + 1] < latest[last] - EPS) last++
      const sharing = last - k + 1
      let begun = earliest[k]
      for (let m = 0; m < sharing; m++) {
        const even = earliest[k] + ((m + 1) * (latest[last] - earliest[k])) / sharing
        const done = m === sharing - 1 ? latest[last] : Math.min(Math.max(even, earliest[k + m + 1]), latest[k + m])
        flips[order[k + m]].seconds = Math.max(0, done - begun)
        begun = done
      }
      k = last + 1
    }

    // When each lever there is room for is done, in order: to count those done within a stretch of time
    const doneAt: number[] = []
    flips.forEach((_, index) => {
      if (!leftHand.late[index]) doneAt.push(leftHand.done[index])
    })
    doneAt.sort((a, b) => a - b)
    /** How many of them are done by a given moment. */
    const doneBy = (time: number): number => {
      let low = 0
      let high = doneAt.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (doneAt[middle] <= time) low = middle + 1
        else high = middle
      }
      return low
    }

    let bad = flips.length + offWritten * 1.25
    flips.forEach((flip, index) => {
      const window = flip.to - flip.from
      if (leftHand.late[index]) {
        // What is left of the free time between the two playings of its string, once the levers that are flipped in it have had theirs
        const others = doneBy(flip.to + EPS) - doneBy(flip.from + EPS)
        flip.seconds = Math.max(0, freeUntil(flip.to) - freeUntil(flip.from) - others * minimumSeconds)
      }
      // With no time between the two playings of its string, what the hand is doing does not come into it
      if (window < minimumSeconds) flip.seconds = window
      flip.verdict = window < minimumSeconds ? 'too-fast' : flip.seconds < comfortableSeconds ? 'tight' : 'fine'
      flip.crowded = anyHand.late[index] && flip.verdict !== 'too-fast'
      flip.handBusy = leftHand.late[index] && !anyHand.late[index] && flip.verdict !== 'too-fast'
      bad += (impossible(flip) ? 1e6 : 0) + (hurried(flip) ? 1e3 : 0)
    })
    return { start, flips, onString, bad, hand: leftHand }
  }
  type Layout = ReturnType<typeof layOut>

  // ---- Every enharmonic way round. Where a lever would have to be flipped
  // with no time for it, the notes near by that two strings could play (in
  // E flat tuning, D sharp on the D string or E flat on the E string) are
  // tried on each, in every combination, and the best kept. A flip is said to
  // be impossible only when none of them makes it possible.
  //
  // Each combination is weighed on the stretch it changes and no further: the
  // strings those notes might be played on, from the note before the first of
  // them to the note after the last, with the flips of other strings around
  // that time as they stand. The whole part is laid out again only for the
  // combination chosen, to make sure of it.
  const onPaper = (index: number) => (notes[index].source?.length ? `note ${notes[index].source![0]}` : `${notes[index].start}:${notes[index].midi}`)
  const together = new Map<string, number[]>()
  notes.forEach((_, index) => {
    if (chosen[index] < 0) return
    const list = together.get(onPaper(index))
    if (list) list.push(index)
    else together.set(onPaper(index), [index])
  })
  /** The first note struck at or after a time. */
  const firstFrom = (time: number): number => {
    let low = 0
    let high = notes.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (struck[middle] < time) low = middle + 1
      else high = middle
    }
    return low
  }

  /**
   * The best way of playing the notes around a flip, as the string for every
   * note: null if none is better than the present one, and undefined if there
   * is no note near by with a choice of string, so nothing to try.
   */
  const improveAround = (plan: Layout, choice: Int8Array, flip: Flip, eachTime = false): Int8Array | null | undefined => {
    // Notes near by with a choice of string. A note on paper goes one way every
    // time a repeat plays it (it can only be written one way), and so does the
    // same note sounded twice at one moment. Only as a last resort (`eachTime`)
    // is each time through a repeat given a choice of its own.
    const groups = new Map<string, { notes: number[]; distance: number }>()
    for (let index = firstFrom(flip.from - ENHARMONIC_REACH); index < notes.length && struck[index] <= flip.to + ENHARMONIC_REACH; index++) {
      if (choice[index] < 0 || pinned.has(index) || places.get(notes[index].midi)!.length < 2) continue
      const alone = eachTime && notes[index].source?.length
      const key = alone ? `playing ${index}` : onPaper(index)
      if (groups.has(key)) continue
      groups.set(key, { notes: alone ? [index] : together.get(key)!, distance: Math.max(0, flip.from - struck[index], struck[index] - flip.to) })
    }
    const choices = [...groups.values()].sort((x, y) => x.distance - y.distance).slice(0, ENHARMONIC_CHOICES)
    if (choices.length === 0) return undefined

    // The stretch that can change: from the first of those notes to the last
    const moving = new Set<number>()
    let first = Infinity
    let last = -Infinity
    let current = 0
    choices.forEach((group, bit) => {
      if (choice[group.notes[0]] === 1) current |= 1 << bit
      for (const index of group.notes) {
        moving.add(index)
        first = Math.min(first, struck[index])
        last = Math.max(last, struck[index])
      }
    })

    // On each string those notes might be played on: the notes that stay, from
    // the one before the stretch to the one after it, and what rings on from earlier
    interface Local { string: number; before: number; after: number; inside: number[]; sounding: number; added: number[] }
    const local = new Map<number, Local>()
    for (const group of choices) {
      for (const [string] of places.get(notes[group.notes[0]].midi)!) {
        if (local.has(string)) continue
        const found: Local = { string, before: -1, after: -1, inside: [], sounding: -Infinity, added: [] }
        for (const index of plan.onString.get(string) ?? []) {
          if (moving.has(index)) continue
          if (struck[index] < first) {
            if (found.before >= 0) found.sounding = Math.max(found.sounding, rings[found.before])
            found.before = index
          } else if (struck[index] <= last) {
            found.inside.push(index)
          } else {
            found.after = index
            break
          }
        }
        local.set(string, found)
      }
    }
    // The flips that stay as they are near by: those of other strings, and of these strings outside the stretch
    const around: Job[] = []
    for (const other of plan.flips) {
      if (other.to < first - ENHARMONIC_REACH - comfortableSeconds || other.from > last + ENHARMONIC_REACH + comfortableSeconds) continue
      const here = local.get(other.string + FIRST_STRING)
      const outside = !here || (here.before >= 0 && other.byNote <= here.before) || (here.after >= 0 && other.afterNote >= here.after)
      if (outside) around.push({ release: other.from, deadline: other.to, key: other.string })
    }

    /** What one way of choosing the strings costs, weighed like a whole layout but on this stretch alone. */
    const costOf = (mask: number): number => {
      for (const found of local.values()) found.added.length = 0
      let cost = 0
      const upOf = (index: number, bit: number) => places.get(notes[index].midi)![bit]
      const bitOf = new Map<number, number>()
      choices.forEach((group, k) => {
        const bit = (mask >> k) & 1
        for (const index of group.notes) {
          const [string] = upOf(index, bit)
          local.get(string)!.added.push(index)
          bitOf.set(index, bit)
          const letter = notes[index].letter
          if (letter && LETTERS.indexOf(letter) !== string % 7) cost += 1.25
        }
      })
      const jobs = around.slice()
      for (const found of local.values()) {
        const played = found.added.length > 0 ? [...found.inside, ...found.added].sort((a, b) => a - b) : found.inside
        const sequence = found.before >= 0 ? [found.before, ...played] : played
        if (found.after >= 0) sequence.push(found.after)
        let sounding = found.sounding
        for (let i = 1; i < sequence.length; i++) {
          const previous = sequence[i - 1]
          const note = sequence[i]
          sounding = Math.max(sounding, rings[previous])
          const up = upOf(note, bitOf.get(note) ?? choice[note])[1]
          if (up === upOf(previous, bitOf.get(previous) ?? choice[previous])[1]) continue
          const window = struck[note] - struck[previous]
          cost += 1
          if (window >= minimumSeconds && window < comfortableSeconds) cost += 1e3
          else if (sounding > struck[note] + EPS) cost += 1e3
          jobs.push({ release: struck[previous], deadline: struck[note], key: found.string - FIRST_STRING })
        }
      }
      // A flip with no time for it is late in any order, so the late ones are all that cannot be made
      for (const late of schedule(jobs, minimumSeconds, minimumSeconds, -Infinity, rests).late) if (late) cost += 1e6
      return cost
    }

    let best = current
    let least = costOf(current)
    for (let mask = 0; mask < 1 << choices.length; mask++) {
      if (mask === current) continue
      const cost = costOf(mask)
      if (cost < least - 1e-9) {
        least = cost
        best = mask
      }
    }
    if (best === current) return null
    const improved = choice.slice()
    choices.forEach((group, k) => {
      for (const index of group.notes) if (!pinned.has(index)) improved[index] = (best >> k) & 1
    })
    return improved
  }

  let plan = layOut(chosen)
  const keyOf = (flip: Flip) => `${flip.string}:${flip.after}:${flip.by}`
  const goInto = (eachTime: boolean) => {
    const tried = new Set<string>()
    // The impossible flips are taken in order. Those before `next` have been looked at
    // already, or can be made: only a new layout puts that in question
    let next = 0
    for (let round = 0; round < ENHARMONIC_ROUNDS; round++) {
      while (next < plan.flips.length && !(impossible(plan.flips[next]) && !tried.has(keyOf(plan.flips[next])))) next++
      const flip = plan.flips[next]
      if (!flip) break
      tried.add(keyOf(flip))
      const improved = improveAround(plan, chosen, flip, eachTime)
      // Nothing to try here: it does not count against the places that can be gone into
      if (improved === undefined) round--
      if (!improved) continue
      const laid = layOut(improved)
      if (laid.bad < plan.bad - 1e-9) {
        chosen = improved
        plan = laid
        next = 0
      }
    }
  }
  goInto(false)
  // A passage played twice may be come to from different music each time (the
  // first time from the bars before it, the second from the end of the repeat),
  // and want a note on one string the first time and on its neighbour the
  // second. That cannot be written, only marked: so it is tried only where a
  // flip is still impossible with every note played one way each time
  if (part.repeats === 'followed' && plan.flips.some(impossible)) goInto(true)
  const { start, flips, onString } = plan
  const stringOf = (index: number) => (chosen[index] < 0 ? null : placeOf(chosen, index)[0])

  // The levers are settled: put each flip into words
  for (const flip of flips) {
    const string = flip.string + FIRST_STRING
    const letter = LETTERS[string % 7] as Letter
    const becomes: Accidental = ACCIDENTALS[ACCIDENTALS.indexOf(open[letter]) + (flip.up ? 1 : 0)]
    flip.name = `${letter}${Math.floor(string / 7)} to ${noteName(letter, becomes, true)}`
    flip.where = describePosition(part, flip.by)
  }

  // ---- When the hand makes each flip, for the marking in the part. The hand
  // takes the levers in the order found above. A lever free for many bars is
  // not flipped the moment its string falls silent: it is left until the bar
  // before it is needed, if the hand has room for it then; failing that, it
  // goes in the last rest that will do, as early in it as may be. No flip is
  // put off so far that a later one would miss its turn.
  {
    const own = minimumSeconds
    /** When a flip is finished that the hand can begin at a given moment: at once, or in its first rest with room. */
    const firstRoom = (begin: number): number => {
      if (!rests) return begin + own
      let low = 0
      let high = rests.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (rests[middle][1] < begin + own - EPS) low = middle + 1
        else high = middle
      }
      for (let i = low; i < rests.length; i++) {
        const from = Math.max(begin, rests[i][0])
        if (rests[i][1] - from >= own - EPS) return from + own
      }
      return Infinity
    }
    /**
     * The latest a flip can be finished that must be done by a given moment,
     * and the earliest it could then be begun without leaving that rest (with
     * no rests to go by, the latest it can be begun).
     */
    const lastRoom = (by: number): { finish: number; begin: number } => {
      if (!rests) return { finish: by, begin: by - own }
      let low = -1
      let high = rests.length - 1
      while (low < high) {
        const middle = (low + high + 1) >> 1
        if (rests[middle][0] + own <= by + EPS) low = middle
        else high = middle - 1
      }
      return low < 0 ? { finish: -Infinity, begin: -Infinity } : { finish: Math.min(by, rests[low][1]), begin: rests[low][0] }
    }
    const { order, late } = plan.hand
    // Working back from the end: the latest each can be finished and leave the hand free for those that follow
    const latest: Array<{ finish: number; begin: number }> = []
    let wanted = Infinity
    for (let k = order.length - 1; k >= 0; k--) {
      const flip = flips[order[k]]
      if (late[order[k]]) continue
      latest[order[k]] = lastRoom(Math.min(flip.to, wanted))
      wanted = latest[order[k]].finish - own
    }
    let free = -Infinity
    for (const index of order) {
      const flip = flips[index]
      if (late[index]) {
        free = Math.max(free, flip.to)
        continue
      }
      const soonest = Math.max(flip.from, free)
      const barBefore = part.bars[Math.max(0, locate(part, flip.by).bar - 1)]
      let finish = firstRoom(Math.max(soonest, barBefore ? secondsAt(part, barBefore.start) : -Infinity))
      if (finish > latest[index].finish + EPS) finish = Math.min(latest[index].finish, Math.max(soonest, latest[index].begin) + own)
      if (!Number.isFinite(finish)) continue
      free = finish
      flip.flipAt = Math.min(flip.by, Math.max(flip.after, positionAt(part, finish - own)))
    }
  }

  /** The name a string gives a note: its letter, and flat, natural or sharp as it is tuned and its lever stands. */
  const soundsAs = (index: number, [string, up]: [number, boolean]): { letter: Letter; accidental: Accidental; name: string; pitch: string } => {
    const letter = LETTERS[string % 7]
    const accidental = ACCIDENTALS[ACCIDENTALS.indexOf(open[letter]) + (up ? 1 : 0)]
    return { letter, accidental, name: noteName(letter, accidental), pitch: pitchName(letter, accidental, notes[index].midi) }
  }

  // ---- Where a flip is possible but hurried, the notes stay on the strings
  // they were written for. But if the neighbouring string would take the hurry
  // out of it, the composer may like to know which note to respell.
  const easier: Array<{ at: number; detail: string }> = []
  {
    const said = new Set<string>()
    let looked = 0
    for (const flip of flips) {
      if (flip.verdict !== 'tight' || impossible(flip) || looked >= ENHARMONIC_ROUNDS) continue
      looked++
      const improved = improveAround(plan, chosen, flip)
      if (!improved) continue
      const laid = layOut(improved)
      const count = (found: Layout, which: (flip: LeverFlip) => boolean) => found.flips.filter(which).length
      if (count(laid, impossible) > count(plan, impossible) || count(laid, hurried) >= count(plan, hurried)) continue
      // Still hurried, on the same string at the same place: this is not the respelling for it
      if (laid.flips.some(other => other.string === flip.string && other.byNote === flip.byNote && hurried(other))) continue
      // One note for each note on paper that moves to its other string
      const moved = new Map<string, number>()
      notes.forEach((_, index) => {
        if (improved[index] !== chosen[index] && !moved.has(onPaper(index))) moved.set(onPaper(index), index)
      })
      if (moved.size === 0 || moved.size > 3) continue
      // Only notes taken off the string they are written for: one put back on it was moved to make a flip possible
      const backOnItsOwn = (index: number) => notes[index].letter !== undefined && LETTERS.indexOf(notes[index].letter!) === placeOf(improved, index)[0] % 7
      if ([...moved.values()].some(backOnItsOwn)) continue
      const [first, ...others] = [...moved.values()]
      const spelt = (index: number) => `${writtenPitch(notes[index])} as ${soundsAs(index, placeOf(improved, index)).name}`
      const respelt = [spelt(first), ...others.map(index => `${notes[index].start - notes[first].start > EPS ? `${describePosition(part, notes[index].start)}: ` : ''}${spelt(index)}`)].join(', ')
      if (said.has(`${notes[first].start}|${respelt}`)) continue
      said.add(`${notes[first].start}|${respelt}`)
      easier.push({ at: notes[first].start, detail: `${respelt}: no hurry then for ${flip.name} at ${flip.where}` })
    }
  }

  const assumed = notes.some(note => note.spellingAssumed)
  const respellings: LeverAnalysis['respellings'] = []
  const placeInPart = new Map(part.notes.map((note, index) => [note, index]))

  // ---- Notes on paper that go on one string one time through a repeat and
  // on its neighbour another: what to write over each
  const byTime: NonNullable<LeverAnalysis['byTime']> = []
  const someTimes = new Set<number>()
  if (part.repeats === 'followed') {
    for (const playings of together.values()) {
      if (playings.length < 2 || !notes[playings[0]].source?.length || playings.every(index => chosen[index] === chosen[playings[0]])) continue
      // The times through that share a way of playing it, in the order they come
      const ways = new Map<string, number[]>()
      for (const index of playings) {
        someTimes.add(index)
        const [string, up] = placeOf(chosen, index)
        const asWritten = notes[index].letter !== undefined && LETTERS.indexOf(notes[index].letter!) === string % 7
        const way = asWritten ? 'as written' : `play as ${soundsAs(index, [string, up]).name}`
        const pass = part.bars[notes[index].bar]?.pass ?? 1
        ways.set(way, [...(ways.get(way) ?? []), pass])
      }
      const text = [...ways].map(([way, passes]) => `${passes.map(ordinal).join(' & ')} time ${way}`).join(', ')
      const first = playings[0]
      byTime.push({ at: notes[first].start, note: placeInPart.get(notes[first]) ?? -1, text })
      report(
        'note', 'respell-by-time',
        'This note is better played on its own string on one time through the repeat and on the neighbouring string, which sounds the same note, on another: each time, a lever would otherwise have to be flipped with no time to do it. A note can only be written one way, so leave it as it is and write over it which string to take each time.',
        notes[first].start, `${writtenPitch(notes[first])}: ${text}`
      )
    }
  }

  notes.forEach((note, index) => {
    if (chosen[index] < 0) return
    const [string, up] = placeOf(chosen, index)
    const written = note.letter ? LETTERS.indexOf(note.letter) : -1
    if (written < 0 || string % 7 === written) return
    const sounds = soundsAs(index, [string, up])
    respellings.push({
      note: placeInPart.get(note) ?? -1,
      letter: sounds.letter,
      accidental: sounds.accidental,
      writtenNote: writtenPitch(note),
      playAsNote: sounds.pitch,
      ...(note.spellingAssumed ? { assumed: true } : {}),
      ...(someTimes.has(index) ? { someTimes: true } : {})
    })
    // Said already, for all the times through together
    if (someTimes.has(index)) return
    const ownString = places.get(note.midi)!.some(([other]) => other % 7 === written)
    // In a part read from a MIDI file nothing was written: a note whose assumed name has no string here simply has the other
    if (note.spellingAssumed && !ownString) return
    report(
      'note', 'respell',
      note.spellingAssumed
        ? 'Better played on the neighbouring string, which sounds the same note: on the string of its plain name a lever would have to be flipped with no time to do it. Mark the note for that string in the part.'
        : ownString
          ? 'Better played on the neighbouring string, which sounds the same note: on its own string a lever would have to be flipped with no time to do it. Write the note as it is played, so the harpist reads the right string.'
          : 'Written for a string that cannot sound it in this tuning; the neighbouring string can. Write the note as it is played, so the harpist reads the right string.',
      note.start, `${writtenPitch(note)} as ${sounds.name}`
    )
  })

  const least = Number(minimumSeconds.toFixed(2))
  for (const flip of flips) {
    const time = `${flip.name} ${withinTime(flip.seconds)}`
    if (flip.ringing) {
      report(
        'warning', 'ringing',
        'A note on this string is written to last until after its lever is flipped. A lever moved against a sounding string buzzes or bends the note: shorten the note, or ask for it to be damped.',
        flip.by, flip.name
      )
    }
    if (flip.verdict === 'too-fast') {
      report('problem', 'too-fast', `There is no time to flip a lever here: the string is needed in both positions almost at once. At this pace a lever needs ${least} s at the very least: leave that much of a gap, or change the notes.`, flip.by, time)
    } else if (flip.crowded) {
      report('problem', 'crowded', `Several levers have to be flipped one after another here, and there is not time for them all. Levers are flipped one at a time, by hand, and at this pace each needs ${least} s: leave more time before these notes, or write so that fewer levers move here.`, flip.by, flip.name)
    } else if (flip.handBusy) {
      report(
        'problem', 'hand-busy',
        `The left hand has no rest in which to flip this lever. Levers are flipped by the left hand, which cannot play the lower staff while it does so, and at this pace each lever needs a rest of ${least} s to itself: a rest that one lever has used is not there for the next. Give the lower staff a rest of that length for each lever, after its string is last played and before the place named.`,
        flip.by, flip.name
      )
    } else if (flip.verdict === 'tight') {
      report('warning', 'tight', `A lever has to be flipped quickly here: in less than the ${Number(comfortableSeconds.toFixed(2))} s that is comfortable at this pace. Possible, but leave the left hand free for it.`, flip.by, time)
    }
    if (flip.cutShort && !impossible(flip)) {
      report(
        'warning', 'cut-short',
        `A note on this string is written to sound almost until its lever has to be in the other position: once it is over there is less than the ${least} s a lever needs at the very least. The time shown for the flip counts from when the string is plucked, so the note will have to be stopped early to make it: write the note shorter, or mark it to be damped.`,
        flip.by,
        (flip.silence ?? 0) < 0.005 ? `${flip.held} sounds right up to the flip, ${flip.name}` : `${flip.held} stops only ${inTime(flip.silence ?? 0)} before the flip, ${flip.name}`
      )
    }
  }
  for (const { at, detail } of easier) {
    report(
      'note', 'easier',
      assumed
        ? 'A lever flip near this note is hurried, and playing the note on the neighbouring string would take the hurry out of it. The levers given keep the plain name of the note, since the flip is possible as it stands.'
        : 'A lever flip near this note is hurried, and an enharmonic spelling would take the hurry out of it: written as shown, the note is played on the neighbouring string and the lever need not be flipped in a hurry. The levers given keep your spelling, since the flip is possible as it stands.',
      at, detail
    )
  }
  if (flips.length > 12) {
    report(
      'note', 'many-flips',
      `${flips.length} lever changes in all. That is a lot for a lever harp: writing as chromatically as for a pedal harp is the commonest mistake. A different tuning may need fewer.`,
      flips[0].by
    )
  }

  // ---- The chart: where the levers start, then a step for each beat in which they move
  const steps: LeverStepPlan[] = [{ at: notes[0]?.start ?? 0, label: 'Start', levers: start, flips: [] }]
  for (const flip of flips) {
    let step = steps[steps.length - 1]
    const label = capitalise(flip.where)
    if (steps.length === 1 || step.label !== label) {
      step = { at: flip.by, label, levers: [...step.levers], flips: [] }
      steps.push(step)
    }
    step.levers[flip.string] = flip.up
    step.flips.push(flip)
  }
  markRepeatedSteps(part, steps, step => step.flips.map(f => `${f.name}${f.verdict}${f.handBusy}${f.crowded}${f.ringing}${f.cutShort}`).join(' '))

  if (notes.some(note => note.gliss === 'start')) {
    report(
      'note', 'glissando',
      'A glissando sounds every string between its two notes, each as its lever is set at that moment, not only the notes written. Say in the part which key the levers should be in for it.',
      notes.find(note => note.gliss === 'start')!.start
    )
  }

  const indexOf = new Map(notes.map((note, index) => [note, index]))
  checkPlaying({
    part,
    notes,
    limits: options,
    instrument: {
      lowest,
      highest,
      tooLow: 'Below the lowest string of this harp (C2).',
      tooHigh: 'Above the highest string of this harp (A6).',
      rightHandLowest: null,
      harmonics: [48, 79]
    },
    stringNumber: note => stringOf(indexOf.get(note)!),
    // A neighbouring string could sound the same pitch only if its other position matches
    hasTwin: note => (places.get(note.midi)?.length ?? 0) > 1,
    // And it can share a repeated note only if nothing wants it in its other position meanwhile,
    // with time either side to flip its lever and flip it back
    twin: (note, from, to) => {
      const index = indexOf.get(note)!
      const other = (places.get(note.midi) ?? []).find(([string]) => string !== stringOf(index))
      if (!other) return null
      for (const played of onString.get(other[0]) ?? []) {
        if (struck[played] < from - comfortableSeconds) continue
        if (struck[played] > to + comfortableSeconds) break
        if (placeOf(chosen, played)[1] !== other[1]) return null
      }
      return soundsAs(index, other).name
    },
    report
  })

  const end = notes.reduce((latest, note) => Math.max(latest, note.start + note.duration), 0)
  return {
    steps,
    flips,
    issues: issues(),
    respellings,
    ...(byTime.length > 0 ? { byTime } : {}),
    strings: part.notes.map(note => {
      const index = indexOf.get(note)
      return index === undefined ? null : stringOf(index)
    }),
    noteCount: notes.length,
    barCount: part.writtenBars ?? part.bars.length,
    seconds: secondsAt(part, end)
  }
}
