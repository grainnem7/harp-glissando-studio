import { LETTERS, Letter, PedalChange, Setting, assessPedalChange, noteName, pitchClass } from '../theory/harp'
import { OpenTuning, leverAccidental, leverChanges } from '../theory/levers'
import { LeverHarpString } from '../types'
import { StepTiming } from '../state/piece'

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** A small number in words, as it is written in a sentence: "two", "ten", "11". */
export const words = (count: number): string => NUMBERS[count] ?? String(count)

/** So many of something: "one lever", "three levers", "14 levers". */
export const some = (count: number, thing: string): string => `${words(count)} ${thing}${count === 1 ? '' : 's'}`

/** What the feet have to do to get from one setting to the next, in a few words. */
export function feetText(changes: PedalChange[]): { text: string; tone: '' | 'is-warn' | 'is-bad' } {
  const { left, right, difficulty } = assessPedalChange(changes)
  const tone = difficulty === 'hard' ? 'is-bad' : difficulty === 'moderate' ? 'is-warn' : ''
  if (left + right === 0) return { text: 'no change', tone: '' }
  if (left === 1 && right === 1) return { text: 'one for each foot', tone }
  if (left + right === 1) return { text: left ? 'left foot' : 'right foot', tone }
  if (left === 0 || right === 0) return { text: `${words(left + right)}, ${left ? 'left' : 'right'} foot`, tone }
  return { text: `${words(left)} left, ${words(right)} right`, tone }
}

/** The pedals that no note wanted here is played on: free to stay where they are. */
export function freePedals(setting: Setting, notes: number[]): Letter[] {
  if (notes.length === 0) return []
  return LETTERS.filter(letter => !notes.includes(pitchClass(letter, setting[letter])))
}

/** A list in words: "A, E and B". */
export const join = (names: string[]): string =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** A pedal change in a sentence: which pedals, and whether the feet can do it at once. */
export function changeSentence(changes: PedalChange[]): { moved: string; feet: string; tone: '' | 'is-warn' | 'is-bad' } {
  const { left, right, difficulty } = assessPedalChange(changes)
  const tone = difficulty === 'hard' ? 'is-bad' : difficulty === 'moderate' ? 'is-warn' : ''
  const moved = join(changes.map(change => noteName(change.letter, change.to, true)))
  if (changes.length === 0) return { moved: '', feet: 'Same pedals as before.', tone: '' }
  if (left === 1 && right === 1) return { moved, feet: 'One for each foot, so both at once.', tone }
  if (changes.length === 1) return { moved, feet: left ? 'Left foot.' : 'Right foot.', tone }
  const busy = [left > 1 ? `${left} for the left foot` : '', right > 1 ? `${right} for the right foot` : ''].filter(Boolean).join(', ')
  if (!busy) return { moved, feet: 'One for each foot, so both at once.', tone }
  // A foot moves one pedal at a time: more than one for a foot takes time
  const time = difficulty === 'hard' ? 'Needs a rest or a slow bar, or start them earlier.' : 'Allow about a beat for each.'
  return { moved, feet: `${busy}, one after another. ${time}`, tone }
}

/** The fifteen keys, flattest first, as a key signature says them. */
export const KEYS: Array<{ fifths: number; major: string; minor: string }> = [
  ['C♭', 'A♭'], ['G♭', 'E♭'], ['D♭', 'B♭'], ['A♭', 'F'], ['E♭', 'C'], ['B♭', 'G'], ['F', 'D'], ['C', 'A'],
  ['G', 'E'], ['D', 'B'], ['A', 'F♯'], ['E', 'C♯'], ['B', 'G♯'], ['F♯', 'D♯'], ['C♯', 'A♯']
].map(([major, minor], i) => ({ fifths: i - 7, major, minor }))

/** Which strings' levers differ between two settings. */
export const flipped = (from: boolean[], to: boolean[]): number[] =>
  to.map((up, i) => (Boolean(up) !== Boolean(from[i]) ? i : -1)).filter(i => i >= 0)

/** A lever change in a few words: "B4 up", "every F up, B4 down". */
export function leverSentence(strings: LeverHarpString[], from: boolean[], to: boolean[]): { text: string; flips: number; tone: '' | 'is-warn' | 'is-bad' } {
  const { changes, flips, difficulty } = leverChanges(strings, from, to)
  const text = changes
    .map(change => `${change.allOctaves ? `every ${change.letter}` : change.octaves.map(octave => `${change.letter}${octave}`).join(' ')} ${change.direction}`)
    .join(', ')
  return { text, flips, tone: difficulty === 'hard' ? 'is-bad' : difficulty === 'moderate' ? 'is-warn' : '' }
}

/** A place written as a bare number is a bar: "17" is "Bar 17". */
export const tidyLabel = (label: string): string => {
  const text = label.trim()
  if (/^(b|bar|m|mm|bar no\.?)\.?\s*\d{1,5}$/i.test(text)) return `Bar ${/\d+/.exec(text)![0]}`
  return /^\d{1,5}$/.test(text) ? `Bar ${text}` : text
}

/** What a setting is called: its place, if one was given (none need be), or its number in the piece. */
export const placeName = (label: string, index: number): string => tidyLabel(label) || (index === 0 ? 'Start' : `Setting ${index + 1}`)

/**
 * A pedal stays where it was put until it is moved again. So a pedal changed
 * at one setting is changed in those after it too, for as long as they had
 * left it alone. A setting that would be spoilt by it is not touched (one set
 * for a named key or scale, or one that would lose a note its passage needs):
 * the change stops there, and the pedal moves back at that setting instead.
 * Returns the new list, how many later settings it reached, and the setting
 * that stopped it, if one did.
 */
export function carryPedals<S extends { pedals: Setting }>(
  steps: S[], at: number, to: Setting, fixed: (step: S, index: number, next: Setting) => boolean = () => false
): { steps: S[]; reached: number; stopped: number | null } {
  const was = steps[at].pedals
  const list = steps.map((step, i) => (i === at ? { ...step, pedals: { ...to } } : step))
  const reached = new Set<number>()
  let stopped: number | null = null
  for (const letter of LETTERS) {
    if (was[letter] === to[letter]) continue
    for (let i = at + 1; i < list.length && list[i].pedals[letter] === was[letter]; i++) {
      const next = { ...list[i].pedals, [letter]: to[letter] }
      if (fixed(steps[i], i, next)) {
        stopped = stopped === null ? i : Math.min(stopped, i)
        break
      }
      list[i] = { ...list[i], pedals: next }
      reached.add(i)
    }
  }
  return { steps: list, reached: reached.size, stopped }
}

/** The same for levers: one moved at a setting stays moved in those after it, until one of them moves it itself, or was set for a key of its own. */
export function carryLevers<S extends { levers: boolean[] }>(
  steps: S[], at: number, to: boolean[], fixed: (step: S, index: number) => boolean = () => false
): { steps: S[]; reached: number; stopped: number | null } {
  const was = steps[at].levers
  const list = steps.map((step, i) => (i === at ? { ...step, levers: [...to] } : step))
  const reached = new Set<number>()
  let stopped: number | null = null
  to.forEach((up, string) => {
    if (Boolean(was[string]) === Boolean(up)) return
    for (let i = at + 1; i < list.length && Boolean(list[i].levers[string]) === Boolean(was[string]); i++) {
      if (fixed(steps[i], i)) {
        stopped = stopped === null ? i : Math.min(stopped, i)
        break
      }
      const levers = [...list[i].levers]
      levers[string] = Boolean(up)
      list[i] = { ...list[i], levers }
      reached.add(i)
    }
  })
  return { steps: list, reached: reached.size, stopped }
}

/** Which pedals move on the way into each setting, as one string a setting: to tell which settings an edit has touched. */
export const pedalMoves = (steps: Array<{ pedals: Setting }>): string[] =>
  steps.map((step, i) => (i === 0 ? '' : LETTERS.filter(letter => steps[i - 1].pedals[letter] !== step.pedals[letter]).map(letter => `${letter}${step.pedals[letter]}`).join()))

/** The same for levers. */
export const leverMoves = (steps: Array<{ levers: boolean[] }>): string[] =>
  steps.map((step, i) => (i === 0 ? '' : step.levers.map((up, string) => (Boolean(up) !== Boolean(steps[i - 1].levers[string]) ? `${string}${up ? 'u' : 'd'}` : '')).join('')))

/**
 * After any change to a list of settings: what a checked score found about the time for a change holds only while
 * the same pedals (or levers) move there, and the name a setting was given holds only while it is set as it was named.
 */
export function settle<S extends { id: string; timing?: StepTiming; name?: string }>(before: S[], after: S[], moves: (steps: S[]) => string[], same: (a: S, b: S) => boolean): S[] {
  const [was, now] = [moves(before), moves(after)]
  const old = new Map(before.map((step, i) => [step.id, i]))
  return after.map((step, i) => {
    const from = old.get(step.id)
    const timed = step.timing && (from === undefined || was[from] !== now[i])
    const renamed = step.name && from !== undefined && step.name === before[from].name && !same(step, before[from])
    return timed || renamed ? { ...step, timing: timed ? undefined : step.timing, name: renamed ? undefined : step.name } : step
  })
}

/** A place that is a rehearsal mark: written in a box, as in a score. */
export const isMark = (label: string): boolean => /^[A-Z]{1,2}\d?$/.test(label.trim())

/** Notes that sound in a setting meant for a glissando on other notes: each would be heard in it. */
export const strayNotes = (setting: Setting, notes: number[]): Letter[] =>
  LETTERS.filter(letter => !notes.includes(pitchClass(letter, setting[letter])))

/** Notes wanted at a setting that the harp does not have as it is set there. */
export const missingNotes = (setting: Setting, notes: number[]): number[] => {
  const has = new Set(LETTERS.map(letter => pitchClass(letter, setting[letter])))
  return notes.filter(pc => !has.has(pc))
}

/**
 * The levers that keep every string sounding the same on a harp tuned another
 * way. A string the new tuning cannot give the same note is set to the nearest
 * it has, and counted.
 */
export function retuneNearest(levers: boolean[], from: OpenTuning, to: OpenTuning): { levers: boolean[]; lost: number } {
  let lost = 0
  const set = levers.map((up, i) => {
    const letter = LETTERS[i % 7]
    const sounding = leverAccidental(from, letter, Boolean(up))
    if (sounding === leverAccidental(to, letter, false)) return false
    if (sounding === leverAccidental(to, letter, true)) return true
    lost++
    // A flat on a string now tuned natural: lever down. A sharp on one now tuned flat: lever up.
    return sounding === 'sharp'
  })
  return { levers: set, lost }
}

/** The twelve notes by their plainest names. */
export const PLAIN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/** What a pedal change asks of the feet, as a harpist would remark on it. */
export function verdictOf(changes: PedalChange[]): { text: string; tone: '' | 'is-warn' | 'is-bad' } {
  const { left, right, movements, difficulty } = assessPedalChange(changes)
  if (movements === 0) return { text: '', tone: '' }
  if (movements === 1) return { text: left && right ? 'one for each foot: both at once' : 'one pedal: quick', tone: '' }
  const foot = left === right ? 'each foot' : left > right ? 'the left foot' : 'the right foot'
  if (difficulty === 'moderate') return { text: `two for ${foot}: allow a beat for each`, tone: 'is-warn' }
  return { text: `${words(movements)} for ${foot}: needs a rest, or start them earlier`, tone: 'is-bad' }
}

/** What a checked score found about the time there is for a change, in a few words; nothing where there is time enough. */
export function timingWords(timing?: StepTiming): { text: string; tone: 'is-warn' | 'is-bad' } | null {
  if (!timing || timing.verdict === 'fine') return null
  // In words: the time to a hundredth of a second says no more to a composer than "no time" does
  return timing.verdict === 'impossible' ? { text: 'no time', tone: 'is-bad' } : { text: 'hurried', tone: 'is-warn' }
}

/** The key nearest a setting, among those given: the one fewest of its notes depart from, if that is two or fewer. */
export function nearestKey(setting: Setting, keys: Array<{ fifths: number; setting: Setting }>): number | undefined {
  let best: number | undefined
  let fewest = 3
  for (const key of keys) {
    const apart = LETTERS.filter(letter => key.setting[letter] !== setting[letter]).length
    if (apart < fewest) {
      fewest = apart
      best = key.fifths
    }
  }
  return best
}

/** What a checked score found about a change, as a clause to follow what the change is. */
export function timingClause(timing?: StepTiming): { text: string; tone: 'is-warn' | 'is-bad' } | null {
  if (!timing || timing.verdict === 'fine') return null
  return timing.verdict === 'impossible'
    ? { text: 'in the score there is no time for this', tone: 'is-bad' }
    : { text: 'in the score this is hurried', tone: 'is-warn' }
}
