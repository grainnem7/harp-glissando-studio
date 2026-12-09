import { ScorePart, describePosition, secondsAt } from './types'

/**
 * Playing a checked part on the harp on screen: each note on the string the
 * analysis gave it, and each pedal or lever change made when a harpist would
 * make it, so that a composer can hear the part and watch what it asks of the
 * feet or the left hand.
 */

export interface PlaybackEvent {
  /** Seconds from the beginning of the part. */
  time: number
  /** Strings to pluck: the string (counted up from C0, seven to the octave) and the pitch it sounds. */
  sound?: Array<{ string: number; midi: number }>
  /** The step of the chart whose setting is made now. */
  step?: number
  /** A new bar begins: where the music has got to, in words. */
  where?: string
}

/** A step of a pedal or lever chart: when its changes are needed, and when their strings were last played. */
export interface PlaybackStep {
  at: number
  released: number
}

/** How long before it is needed a change is shown being made, when there is time (seconds). */
const AHEAD = 0.35
/** How far ahead of its note a grace note is played (seconds). */
const GRACE = 0.07

/**
 * Everything that happens in a part, in order. `strings` gives the string
 * each note of the part is played on (null for a note that cannot be played);
 * `steps` are the chart's steps after the opening one.
 */
export function buildTimeline(part: ScorePart, strings: Array<number | null>, steps: PlaybackStep[]): PlaybackEvent[] {
  const events: PlaybackEvent[] = []

  for (const bar of part.bars) {
    events.push({ time: secondsAt(part, bar.start), where: describePosition(part, bar.start, false) })
  }

  steps.forEach((step, index) => {
    const needed = secondsAt(part, step.at)
    const released = Number.isFinite(step.released) ? secondsAt(part, step.released) : -Infinity
    // As a harpist would: once the strings are free, a little before they are wanted
    const time = Math.max(0, Math.min(needed - 0.02, Math.max(released + 0.03, needed - AHEAD)))
    events.push({ time, step: index + 1 })
  })

  let chord: PlaybackEvent | undefined
  part.notes.forEach((note, index) => {
    const string = strings[index]
    if (string === null || string === undefined) return
    const time = Math.max(0, secondsAt(part, note.start) - (note.grace ? GRACE : 0))
    if (!chord || Math.abs(chord.time - time) > 1e-6) {
      chord = { time, sound: [] }
      events.push(chord)
    }
    chord.sound!.push({ string, midi: note.midi })
  })

  // In time order; at one moment the bar is announced first, then the setting made, then the notes played
  const rank = (event: PlaybackEvent) => (event.where ? 0 : event.step !== undefined ? 1 : 2)
  return events.sort((a, b) => a.time - b.time || rank(a) - rank(b))
}

/** The step whose setting is in force just before a moment: 0 is the opening setting. */
export function stepBefore(events: PlaybackEvent[], time: number): number {
  let step = 0
  for (const event of events) {
    if (event.time >= time) break
    if (event.step !== undefined) step = event.step
  }
  return step
}

export interface PlaybackHandlers {
  sound: (notes: Array<{ string: number; midi: number }>) => void
  step: (index: number) => void
  where: (label: string) => void
  /** Called once when the last note has had time to ring. */
  end: () => void
}

/**
 * Play a timeline from a moment (in seconds). Returns a function that stops
 * it. `clock` gives the time in milliseconds; it is a parameter so that the
 * player can be tested without waiting.
 */
export function playTimeline(
  events: PlaybackEvent[],
  from: number,
  handlers: PlaybackHandlers,
  clock: () => number = () => performance.now()
): () => void {
  // A moment's pause before the first note, so that the start is not clipped
  const started = clock() + 150
  let next = events.findIndex(event => event.time >= from - 1e-6)
  if (next < 0) next = events.length
  const last = events.length > 0 ? events[events.length - 1].time : 0
  let stopped = false

  const tick = () => {
    if (stopped) return
    const now = from + (clock() - started) / 1000
    while (next < events.length && events[next].time <= now) {
      const event = events[next++]
      if (event.where) handlers.where(event.where)
      if (event.step !== undefined) handlers.step(event.step)
      if (event.sound) handlers.sound(event.sound)
    }
    if (next >= events.length && now > last + 2) {
      stop()
      handlers.end()
    }
  }
  const timer = setInterval(tick, 15)
  const stop = () => {
    stopped = true
    clearInterval(timer)
  }
  return stop
}
