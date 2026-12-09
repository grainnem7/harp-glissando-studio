import { describe, it, expect } from 'vitest'
import { analysePart } from './analyse'
import { ScoreNote, ScorePart } from './types'

/**
 * The planner says a pedal change is impossible only if no enharmonic
 * spelling of the notes makes it possible. Here that is checked against a
 * separate, slow and simple reckoning: for short passages made up at random,
 * every way of giving every note to one or other of the strings that can
 * sound it is tried, and the fewest impossible changes found that way must
 * be what the planner finds.
 */

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
const SEMITONE = [0, 2, 4, 5, 7, 9, 11]
const ACCIDENTALS = ['flat', 'natural', 'sharp'] as const
const LEFT_FOOT = [1, 0, 6] // D, C, B
const BPM = 120
const MINIMUM = 0.25
const FOOT = 0.5

/** The strings (letter, pedal position) that can sound a pitch class. */
const stringsFor = (pc: number): Array<[number, number]> => {
  const found: Array<[number, number]> = []
  for (let letter = 0; letter < 7; letter++) {
    const digit = (pc - SEMITONE[letter] + 13) % 12
    if (digit <= 2) found.push([letter, digit])
  }
  return found
}

interface Sound { start: number; midi: number }

/** A short passage: a wandering, largely chromatic line with a few two-note chords, in notes of mixed length. */
function passage(seed: number): Sound[] {
  let state = seed * 2654435761 % 2147483647
  const random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  const sounds: Sound[] = []
  let midi = 60 + Math.floor(random() * 12)
  let start = 0
  const count = 8 + Math.floor(random() * 4)
  for (let i = 0; i < count; i++) {
    midi += [-2, -1, -1, -1, 1, 1, 1, 2][Math.floor(random() * 8)]
    sounds.push({ start, midi })
    if (random() < 0.2) sounds.push({ start, midi: midi + 3 + Math.floor(random() * 5) })
    start += [0.25, 0.25, 0.25, 0.5, 0.5, 1][Math.floor(random() * 6)]
  }
  return sounds
}

/** The fewest impossible pedal changes over every choice of strings, by trying them all. */
function fewestImpossible(sounds: Sound[]): number {
  const seconds = (start: number) => (start * 60) / BPM
  const choices = sounds.map(sound => stringsFor(sound.midi % 12))
  let fewest = Infinity
  const total = choices.reduce((product, options) => product * options.length, 1)
  for (let combination = 0; combination < total; combination++) {
    // The uses of each letter in time order: [time, position]
    const uses: Array<Array<[number, number]>> = LETTERS.map(() => [])
    let rest = combination
    let possible = true
    sounds.forEach((sound, index) => {
      const [letter, digit] = choices[index][rest % choices[index].length]
      rest = Math.floor(rest / choices[index].length)
      const last = uses[letter][uses[letter].length - 1]
      if (last && last[0] === sound.start) {
        if (last[1] !== digit) possible = false // one string asked for two notes at once
      } else {
        uses[letter].push([sound.start, digit])
      }
    })
    if (!possible) continue

    const changes: Array<{ letter: number; after: number; by: number }> = []
    uses.forEach((list, letter) => {
      for (let k = 1; k < list.length; k++) {
        if (list[k][1] !== list[k - 1][1]) changes.push({ letter, after: seconds(list[k - 1][0]), by: seconds(list[k][0]) })
      }
    })
    // Each foot takes its changes in whatever order leaves fewest undone in time: a change can be
    // made once its string was last played, takes a quarter of a second, and the foot needs half a
    // second from finishing one pedal to finishing another (a quarter if it is the same pedal again)
    let impossible = 0
    for (const foot of [0, 1]) {
      const mine = changes.filter(change => (LEFT_FOOT.includes(change.letter) ? 0 : 1) === foot)
      let least = mine.length
      // A change with no time at all is late in any order
      const hopeless = mine.filter(change => change.after + MINIMUM > change.by + 1e-6).length
      const order: typeof mine = []
      const used = mine.map(() => false)
      const tryOrders = () => {
        if (order.length === mine.length) {
          let free = -Infinity
          let pedal = -1
          let late = 0
          for (const change of order) {
            const finish = Math.max(change.after + MINIMUM, free + (change.letter === pedal ? MINIMUM : FOOT))
            if (finish > change.by + 1e-6) late++
            free = Math.max(free, Math.min(finish, change.by))
            pedal = change.letter
          }
          least = Math.min(least, late)
          return
        }
        for (let i = 0; i < mine.length && least > hopeless; i++) {
          if (used[i]) continue
          used[i] = true
          order.push(mine[i])
          tryOrders()
          order.pop()
          used[i] = false
        }
      }
      tryOrders()
      impossible += least
      if (impossible >= fewest) break
    }
    fewest = Math.min(fewest, impossible)
  }
  return fewest
}

/** The passage as a part, each note spelled with a sharp or a flat at random, as a composer who does not know the harp might. */
function asPart(sounds: Sound[], seed: number): ScorePart {
  const notes: ScoreNote[] = sounds.map((sound, index) => {
    const options = stringsFor(sound.midi % 12)
    const [letter, digit] = options[(seed + index * 7) % options.length]
    return {
      start: sound.start, duration: 0.25, midi: sound.midi, bar: Math.floor(sound.start / 4), staff: 1,
      letter: LETTERS[letter], accidental: ACCIDENTALS[digit]
    }
  })
  const length = Math.ceil((sounds[sounds.length - 1].start + 1) / 4)
  const bars = Array.from({ length }, (_, i) => ({ number: String(i + 1), start: i * 4, length: 4, beat: 1 }))
  return { name: 'Harp', index: 0, twoStaves: false, bars, notes, tempos: [{ at: 0, bpm: BPM }], tempoAssumed: false }
}

describe('saying a change is impossible only when no enharmonic spelling makes it possible', () => {
  it('finds as few impossible changes as trying every spelling does', () => {
    const worse: string[] = []
    let withTrouble = 0
    for (let seed = 1; seed <= 120; seed++) {
      const sounds = passage(seed)
      const best = fewestImpossible(sounds)
      const found = analysePart(asPart(sounds, seed)).changes.filter(change => change.verdict === 'too-fast' || change.crowded).length
      if (best > 0) withTrouble++
      if (found !== best) worse.push(`passage ${seed}: planner ${found}, possible ${best}`)
    }
    // Enough of the passages are hard for the comparison to mean something
    expect(withTrouble).toBeGreaterThan(8)
    expect(worse).toEqual([])
  }, 120000)
})
