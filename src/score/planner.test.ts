import { describe, it, expect } from 'vitest'
import { analysePart } from './analyse'
import { ScoreNote, ScorePart } from './types'

/**
 * A guard on how well the pedalling is planned, on parts made up by rule: a
 * wandering line in quavers over chords, changing key every few bars, with
 * now and then a note bent by a semitone. The figures were measured when the
 * planner was last improved; a change that makes them worse has made the
 * planner worse.
 */

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
const SEMITONE = [0, 2, 4, 5, 7, 9, 11]
const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const ACCIDENTALS = ['flat', 'natural', 'sharp'] as const

function madeUpPart(seed: number, bpm: number, chromatic: number): ScorePart {
  let state = seed * 7919 + 17
  const random = () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
  const pick = (n: number) => Math.floor(random() * n)
  let key = pick(9) - 4 // sharps if positive, flats if negative
  const inKey = (letter: number) => {
    const name = LETTERS[letter]
    if (key > 0 && SHARPS.slice(0, key).includes(name)) return 1
    if (key < 0 && SHARPS.slice(7 + key).includes(name)) return -1
    return 0
  }
  const notes: ScoreNote[] = []
  const bars = []
  let string = 28 // counted from C0, seven to the octave
  let nextKey = 2 + pick(3)
  for (let bar = 0; bar < 16; bar++) {
    if (bar === nextKey) {
      key = Math.max(-6, Math.min(6, key + (pick(2) ? 1 : -1) * (1 + pick(3))))
      nextKey = bar + 2 + pick(3)
    }
    bars.push({ number: String(bar + 1), start: bar * 4, length: 4, beat: 1 })
    const add = (on: number, start: number, duration: number, staff: number, bend = 0) => {
      const letter = on % 7
      const alter = Math.max(-1, Math.min(1, inKey(letter) + bend))
      notes.push({
        start, duration, staff, bar,
        midi: 12 * (Math.floor(on / 7) + 1) + SEMITONE[letter] + alter,
        letter: LETTERS[letter],
        accidental: ACCIDENTALS[alter + 1]
      })
    }
    for (let half = 0; half < 2; half++) {
      const root = 14 + pick(7)
      for (const step of [0, 2, 4]) add(root + step, bar * 4 + half * 2, 2, 2)
    }
    for (let quaver = 0; quaver < 8; quaver++) {
      string = Math.max(24, Math.min(44, string + pick(7) - 3))
      add(string, bar * 4 + quaver * 0.5, 0.5, 1, random() < chromatic ? (pick(2) ? 1 : -1) : 0)
    }
  }
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi)
  return { name: 'Harp', index: 0, twoStaves: true, bars, notes, tempos: [{ at: 0, bpm }], tempoAssumed: false }
}

/** How many made-up parts are tried, and the unplayable changes found in them when last measured. */
const PARTS = 12
const LIMITS = { moderate: 13, quick: 20 }

describe('how well the pedalling is planned', () => {
  const tally = (bpm: number, chromatic: number, options = {}) => {
    const sum = { unplayable: 0, changes: 0, respellings: 0 }
    for (let seed = 1; seed <= PARTS; seed++) {
      const result = analysePart(madeUpPart(seed, bpm, chromatic), options)
      sum.unplayable += result.changes.filter(change => change.verdict === 'too-fast' || change.crowded).length
      sum.changes += result.changes.length
      sum.respellings += result.respellings.length
    }
    return sum
  }
  // Quavers a little faster than a single pedal can be moved, and a good deal faster
  const moderate = tally(132, 0.06)
  const quick = tally(168, 0.06)
  const kept = tally(132, 0.06, { keepSpelling: true })

  it('leaves few changes a harpist could not make, at a quick tempo and a very quick one', () => {
    expect(moderate.unplayable).toBeLessThanOrEqual(LIMITS.moderate)
    expect(quick.unplayable).toBeLessThanOrEqual(LIMITS.quick)
  })

  it('does so without rewriting everything', () => {
    // Well under one respelling in two bars
    expect(moderate.respellings).toBeLessThan(PARTS * 16 * 0.5)
  })

  it('does much better with enharmonic strings than without', () => {
    // Keeping the spelling, a note moves to another string only where its own cannot sound it at all
    expect(kept.respellings).toBeLessThan(moderate.respellings / 4)
    expect(kept.unplayable).toBeGreaterThan(moderate.unplayable * 2)
  })
})
