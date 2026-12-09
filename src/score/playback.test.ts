import { describe, it, expect, vi, afterEach } from 'vitest'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { buildTimeline, playTimeline, stepBefore } from './playback'
import { ScoreNote, ScorePart } from './types'
import { LEVER_TUNINGS } from '../theory/levers'

const KEYS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** A part in 4/4 at 120 from [start, duration, "F#4", ...]. */
function part(events: Array<[number, number, ...string[]]>, grace: number[] = []): ScorePart {
  const notes: ScoreNote[] = []
  events.forEach(([start, duration, ...names], index) => {
    for (const name of names) {
      const [, letter, sign, octave] = name.match(/^([A-G])(#|b)?(\d)$/)!
      const alter = sign === '#' ? 1 : sign === 'b' ? -1 : 0
      notes.push({
        start, duration, bar: Math.floor(start / 4), staff: 1,
        midi: 12 * (Number(octave) + 1) + KEYS[letter] + alter,
        letter: letter as ScoreNote['letter'],
        accidental: (['flat', 'natural', 'sharp'] as const)[alter + 1],
        grace: grace.includes(index) || undefined
      })
    }
  })
  const bars = [0, 1].map(i => ({ number: String(i + 1), start: i * 4, length: 4, beat: 1 }))
  return { name: 'Harp', index: 0, twoStaves: false, bars, notes, tempos: [{ at: 0, bpm: 120 }], tempoAssumed: false }
}

describe('playing a checked part', () => {
  // F and A, then four beats later F sharp: the F pedal moves in between
  const music = part([[0, 1, 'F4', 'A4'], [1, 1, 'C5'], [4, 1, 'F#4'], [5, 1, 'G4']])
  const analysis = analysePart(music)
  const steps = analysis.steps.slice(1).map(step => ({ at: step.at, released: Math.max(...step.changes.map(c => c.after ?? -Infinity)) }))
  const timeline = buildTimeline(music, analysis.strings, steps)

  it('knows the string each note is played on', () => {
    // Counted from C0, seven to the octave: F4 is string 31, A4 33, C5 35; F sharp is the F string again
    expect(analysis.strings).toEqual([31, 33, 35, 31, 32])
    const levers = analyseLeverPart(music, LEVER_TUNINGS.find(tuning => tuning.id === 'C')!.open)
    expect(levers.strings).toEqual([31, 33, 35, 31, 32])
  })

  it('puts the bars, the notes and the pedal changes in order', () => {
    expect(timeline.map(event => [event.time, event.where ?? (event.step !== undefined ? `step ${event.step}` : event.sound!.map(s => s.midi).join('+'))])).toEqual([
      [0, 'bar 1'],
      [0, '65+69'],
      [0.5, '72'],
      // F sharp is wanted at 2 seconds; the pedal is moved a little before, long after the F has been played
      [1.65, 'step 1'],
      [2, 'bar 2'],
      [2, '66'],
      [2.5, '67']
    ])
    expect(timeline[1].sound).toEqual([{ string: 31, midi: 65 }, { string: 33, midi: 69 }])
  })

  it('moves a pedal as late as it must when there is hardly time, and plays a grace note just before its beat', () => {
    const quick = part([[0, 0.5, 'F4'], [0.5, 0.5, 'F#4'], [1, 0, 'A4'], [1, 1, 'B4']], [2])
    const found = analysePart(quick, { keepSpelling: true })
    const events = buildTimeline(quick, found.strings, found.steps.slice(1).map(step => ({ at: step.at, released: 0 })))
    // The F is played at 0 and the F sharp at 0.25 s: the pedal goes just after the one, before the other
    expect(events.find(event => event.step === 1)!.time).toBeCloseTo(0.03)
    expect(events.filter(event => event.sound).map(event => Number(event.time.toFixed(2)))).toEqual([0, 0.25, 0.43, 0.5])
  })

  it('knows which setting is in force at any moment', () => {
    expect(stepBefore(timeline, 0)).toBe(0)
    expect(stepBefore(timeline, 1.6)).toBe(0)
    expect(stepBefore(timeline, 2)).toBe(1)
  })

  describe('in time', () => {
    afterEach(() => vi.useRealTimers())

    it('plays from a given moment, and stops when asked or at the end', () => {
      vi.useFakeTimers()
      let now = 0
      const heard: string[] = []
      const handlers = {
        sound: (notes: Array<{ midi: number }>) => heard.push(notes.map(n => n.midi).join('+')),
        step: (index: number) => heard.push(`step ${index}`),
        where: (label: string) => heard.push(label),
        end: () => heard.push('end')
      }
      const advance = (ms: number) => {
        for (let passed = 0; passed < ms; passed += 15) {
          now += 15
          vi.advanceTimersByTime(15)
        }
      }

      // From one second in: the first bar's first notes are not played again
      const stop = playTimeline(timeline, 1, handlers, () => now)
      advance(100)
      expect(heard).toEqual([])
      advance(800)
      expect(heard).toEqual(['step 1'])
      advance(450)
      expect(heard).toEqual(['step 1', 'bar 2', '66'])
      stop()
      advance(3000)
      expect(heard).toEqual(['step 1', 'bar 2', '66'])

      // Left alone, it plays to the end and says so once the last note has rung
      heard.length = 0
      playTimeline(timeline, 2.4, handlers, () => now)
      advance(400)
      expect(heard).toEqual(['67'])
      advance(2200)
      expect(heard).toEqual(['67', 'end'])
    })
  })
})
