import { describe, it, expect } from 'vitest'
import { generateHarpStrings, applyPedalToNote } from './musicTheory'
import { PedalPositions } from '../types'

const naturals: PedalPositions = {
  D: 'natural', C: 'natural', B: 'natural', E: 'natural', F: 'natural', G: 'natural', A: 'natural'
}

describe('pedal harp strings', () => {
  it('has 47 strings from C1 to G7 at full range', () => {
    const strings = generateHarpStrings('full')
    expect(strings).toHaveLength(47)
    expect(`${strings[0].note}${strings[0].octave}`).toBe('C1')
    expect(`${strings[46].note}${strings[46].octave}`).toBe('G7')
  })

  it('colours C strings red and F strings navy', () => {
    for (const string of generateHarpStrings('full')) {
      expect(string.color).toBe(string.note === 'C' ? 'red' : string.note === 'F' ? 'navy' : 'neutral')
    }
  })

  it('applies pedals as semitone shifts', () => {
    expect(applyPedalToNote('A', 4, naturals).frequency).toBeCloseTo(440, 1)
    expect(applyPedalToNote('A', 4, { ...naturals, A: 'flat' }).frequency).toBeCloseTo(415.3, 1)
    expect(applyPedalToNote('A', 4, { ...naturals, A: 'sharp' }).frequency).toBeCloseTo(466.16, 1)
  })

  it('handles enharmonic pedals that cross a letter or octave boundary', () => {
    // C♭4 sounds as B3, B♯4 as C5, E♯ as F, F♭ as E
    expect(applyPedalToNote('C', 4, { ...naturals, C: 'flat' }).frequency).toBeCloseTo(246.94, 1)
    expect(applyPedalToNote('B', 4, { ...naturals, B: 'sharp' }).frequency).toBeCloseTo(523.25, 1)
    expect(applyPedalToNote('E', 4, { ...naturals, E: 'sharp' }).frequency).toBeCloseTo(349.23, 1)
    expect(applyPedalToNote('F', 4, { ...naturals, F: 'flat' }).frequency).toBeCloseTo(329.63, 1)
  })
})
