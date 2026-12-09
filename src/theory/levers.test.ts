import { describe, it, expect } from 'vitest'
import { generateLeverHarpStrings, calculateLeverHarpPitch, LEVER_HARP_STRING_COUNT } from '../utils/musicTheory'
import { pitchClass as pitchClassOfName } from '../test/pitchClass'
import { LETTERS, findSettings, pitchSet, pitchSetType, soundingSet } from './harp'
import {
  DEFAULT_TUNING,
  LEVER_TUNINGS,
  availableKeys,
  currentKey,
  leverAllowed,
  leverChanges,
  leversForSetting,
  matchTuning,
  retuneLevers,
  tuningWithFlats,
  uniformSetting
} from './levers'

const MAJOR = [0, 2, 4, 5, 7, 9, 11]

describe('lever harp strings', () => {
  it('has 34 strings from C2 to A6', () => {
    const strings = generateLeverHarpStrings(DEFAULT_TUNING.open)
    expect(strings).toHaveLength(LEVER_HARP_STRING_COUNT)
    expect(`${strings[0].note}${strings[0].octave}`).toBe('C2')
    expect(`${strings[33].note}${strings[33].octave}`).toBe('Ab6')
  })

  it.each(LEVER_TUNINGS.map(t => [t.name, t] as const))('tuned in %s, levers down gives that key', (name, tuning) => {
    const strings = generateLeverHarpStrings(tuning.open)
    expect(currentKey(strings, tuning.open)?.major).toBe(name)
  })

  it('raises a string by exactly one semitone, keeping its letter', () => {
    for (const tuning of LEVER_TUNINGS) {
      for (const string of generateLeverHarpStrings(tuning.open)) {
        const raised = calculateLeverHarpPitch({ ...string, leverEngaged: true })
        expect(raised.frequency / string.frequency).toBeCloseTo(Math.pow(2, 1 / 12), 3)
        expect(raised.note[0]).toBe(string.baseNote[0])
        expect(pitchClassOfName(raised.note)).toBe((pitchClassOfName(string.baseNote) + 1) % 12)
      }
    }
  })

  it('tunes flat strings a semitone below the natural, including C♭ and F♭', () => {
    const allFlat = generateLeverHarpStrings(tuningWithFlats([...LETTERS]))
    const natural = generateLeverHarpStrings(tuningWithFlats([]))
    allFlat.forEach((string, i) => {
      expect(natural[i].frequency / string.frequency).toBeCloseTo(Math.pow(2, 1 / 12), 2)
    })
  })
})

describe('keys available in each tuning', () => {
  it('E♭ tuning reaches E♭ major round to E major', () => {
    const keys = availableKeys(DEFAULT_TUNING.open)
    expect(keys.map(k => k.major)).toEqual([
      'E♭ major', 'B♭ major', 'F major', 'C major', 'G major', 'D major', 'A major', 'E major'
    ])
    expect(keys.map(k => k.minor)).toEqual([
      'C minor', 'G minor', 'D minor', 'A minor', 'E minor', 'B minor', 'F♯ minor', 'C♯ minor'
    ])
    expect(keys.find(k => k.major === 'A major')!.raised.sort()).toEqual(['A', 'B', 'C', 'E', 'F', 'G'])
  })

  it('A♭ tuning reaches A♭ major round to A major; C tuning reaches C major round to C♯ major', () => {
    const ab = availableKeys(LEVER_TUNINGS.find(t => t.id === 'Ab')!.open).map(k => k.major)
    expect(ab[0]).toBe('A♭ major')
    expect(ab[ab.length - 1]).toBe('A major')
    const c = availableKeys(LEVER_TUNINGS.find(t => t.id === 'C')!.open).map(k => k.major)
    expect(c[0]).toBe('C major')
    expect(c[c.length - 1]).toBe('C♯ major')
  })

  it.each(LEVER_TUNINGS.map(t => [t.name, t] as const))('every key offered in %s tuning really sounds that major scale', (_name, tuning) => {
    const strings = generateLeverHarpStrings(tuning.open)
    for (const key of availableKeys(tuning.open)) {
      const levers = leversForSetting(strings, tuning.open, key.setting)
      const sounding = new Set(strings.map((string, i) =>
        pitchClassOfName(calculateLeverHarpPitch({ ...string, leverEngaged: levers[i] }).note)
      ))
      const root = pitchClassOfName(key.major.split(' ')[0])
      expect(sounding).toEqual(new Set(MAJOR.map(step => (root + step) % 12)))
      expect(soundingSet(key.setting)).toEqual([...sounding].sort((a, b) => a - b))
    }
  })

  it('recognises preset and custom tunings', () => {
    expect(matchTuning(tuningWithFlats(['B', 'E', 'A']))?.id).toBe('Eb')
    expect(matchTuning(tuningWithFlats(['F']))).toBeNull()
  })
})

describe('lever settings', () => {
  it('reports no single setting when octaves differ', () => {
    const strings = generateLeverHarpStrings(DEFAULT_TUNING.open)
    expect(uniformSetting(strings, DEFAULT_TUNING.open)).not.toBeNull()
    strings[5] = { ...strings[5], leverEngaged: true } // one A lever only
    expect(uniformSetting(strings, DEFAULT_TUNING.open)).toBeNull()
    expect(currentKey(strings, DEFAULT_TUNING.open)).toBeNull()
  })

  it('limits the finder to what the levers can reach', () => {
    const allowed = leverAllowed(DEFAULT_TUNING.open)
    // D♭ major needs D♭ and G♭, which an E♭-tuned harp does not have
    expect(findSettings(pitchSet(1, pitchSetType('major')!), { allowed }).exact).toEqual([])
    expect(findSettings(pitchSet(7, pitchSetType('major')!), { allowed }).exact).toHaveLength(1)
  })

  it('summarises lever changes by letter and counts individual flips', () => {
    const open = DEFAULT_TUNING.open
    const strings = generateLeverHarpStrings(open)
    const down = strings.map(() => false)
    const bFlatMajor = leversForSetting(strings, open, availableKeys(open)[1].setting)

    const toBFlat = leverChanges(strings, down, bFlatMajor)
    expect(toBFlat.changes).toHaveLength(1)
    expect(toBFlat.changes[0]).toMatchObject({ letter: 'A', direction: 'up', allOctaves: true })
    expect(toBFlat.flips).toBe(5)

    const oneLever = down.map((_, i) => i === 3)
    expect(leverChanges(strings, down, oneLever)).toMatchObject({ flips: 1, difficulty: 'easy' })
    expect(leverChanges(strings, down, down).difficulty).toBe('none')
  })
})

describe('retuning', () => {
  it('keeps every string sounding the same when the new tuning can reach it', () => {
    const eb = LEVER_TUNINGS.find(t => t.id === 'Eb')!.open
    const c = LEVER_TUNINGS.find(t => t.id === 'C')!.open
    const strings = generateLeverHarpStrings(eb)
    const sounding = (open: typeof eb, levers: boolean[]) =>
      generateLeverHarpStrings(open).map((s, i) => calculateLeverHarpPitch({ ...s, leverEngaged: levers[i] }).note)

    // G major exists in both tunings
    const gMajor = leversForSetting(strings, eb, availableKeys(eb).find(k => k.major === 'G major')!.setting)
    const inC = retuneLevers(gMajor, eb, c)!
    expect(inC).not.toBeNull()
    expect(sounding(c, inC)).toEqual(sounding(eb, gMajor))
    // Only the F levers are up in C tuning
    expect(inC.filter(Boolean)).toHaveLength(5)
  })

  it('reports when the new tuning cannot reach a note', () => {
    const eb = LEVER_TUNINGS.find(t => t.id === 'Eb')!.open
    const c = LEVER_TUNINGS.find(t => t.id === 'C')!.open
    // E♭ major (all levers down in E♭ tuning) needs flats that a C-tuned harp does not have
    expect(retuneLevers(generateLeverHarpStrings(eb).map(() => false), eb, c)).toBeNull()
  })
})
