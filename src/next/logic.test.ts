import { describe, expect, it } from 'vitest'
import { ALL_NATURAL, Setting } from '../theory/harp'
import { availableKeys, tuningWithFlats } from '../theory/levers'
import { leverPicture, nameLeverSetting, oddStrings } from '../theory/leverPicture'
import { generateLeverHarpStrings } from '../utils/musicTheory'
import { carryLevers, carryPedals, missingNotes, nearestKey, pedalMoves, placeName, retuneNearest, settle, some, strayNotes, tidyLabel, timingClause, verdictOf } from './logic'
import { decodePiece, emptyPiece, encodePiece } from '../state/piece'
import { readNotes } from './notes'
import { nameSetting, pedalChanges } from '../theory/harp'

const step = (pedals: Partial<Setting>) => ({ pedals: { ...ALL_NATURAL, ...pedals } })

describe('a pedal stays where it is put', () => {
  it('is carried into the settings after, as far as one that moves it itself', () => {
    const steps = [step({}), step({ F: 'sharp' }), step({ F: 'sharp', C: 'sharp' }), step({ F: 'sharp', C: 'sharp', D: 'flat' }), step({ D: 'sharp' })]
    const { steps: after, reached } = carryPedals(steps, 0, { ...ALL_NATURAL, D: 'flat', F: 'flat' })
    // D was natural in the first three after it, flat in the fourth (its own doing): only the natural ones follow
    expect(after.map(s => s.pedals.D)).toEqual(['flat', 'flat', 'flat', 'flat', 'sharp'])
    // F was already sharp in the next: it had moved it, so nothing follows
    expect(after.map(s => s.pedals.F)).toEqual(['flat', 'sharp', 'sharp', 'sharp', 'natural'])
    expect(reached).toBe(2)
  })

  it('touches nothing when the setting is the last, or is put where it was', () => {
    const steps = [step({}), step({ G: 'sharp' })]
    expect(carryPedals(steps, 1, { ...ALL_NATURAL, G: 'flat' }).reached).toBe(0)
    expect(carryPedals(steps, 0, { ...ALL_NATURAL }).steps[1].pedals.G).toBe('sharp')
  })

  it('does the same for levers, string by string', () => {
    const none = Array.from({ length: 34 }, () => false)
    const up = (...strings: number[]) => none.map((_, i) => strings.includes(i))
    const steps = [{ levers: up() }, { levers: up() }, { levers: up(6) }, { levers: up() }]
    const { steps: after, reached } = carryLevers(steps, 0, up(6, 13))
    expect(after[1].levers[6]).toBe(true)
    expect(after[1].levers[13]).toBe(true)
    // The third had raised string 6 itself; the fourth lowered it again: that is theirs to say
    expect(after[3].levers[6]).toBe(false)
    expect(after[3].levers[13]).toBe(true)
    expect(reached).toBe(3)
  })
})

describe('reading notes as they are typed', () => {
  const read = (text: string) => readNotes(text)

  it('reads the usual ways of writing a note, and keeps the spelling', () => {
    expect(read('Eb F# G Bb').notes).toEqual([3, 6, 7, 10])
    expect(read('E♭, F♯; g').notes).toEqual([3, 6, 7])
    expect(read('E-flat C-sharp').notes).toEqual([1, 3])
    expect(read('C sharp').notes).toEqual([1])
    expect(read('C sharp').names.get(1)).toBe('C♯')
    expect(read('G# Ab').names.get(8)).toBe('A♭')
    expect(read('bb').notes).toEqual([10])
  })

  it('reads notes run together, with octave numbers, and double signs', () => {
    expect(read('CEG').notes).toEqual([0, 4, 7])
    expect(read('C4-E4-G4').notes).toEqual([0, 4, 7])
    expect(read('Fx').notes).toEqual([7])
    expect(read('Fx').names.get(7)).toBe('F𝄪')
    expect(read('Ebb').notes).toEqual([2])
    expect(read('F## Cb').notes).toEqual([7, 11])
  })

  it('says what it could not read, and does not guess', () => {
    const { notes, unread } = read('hello C do re mi H')
    expect(notes).toEqual([0])
    expect(unread).toEqual(['hello', 'do', 're', 'mi', 'H'])
  })
})

describe('places and verdicts', () => {
  it('takes a bare number for a bar', () => {
    expect(tidyLabel(' 17 ')).toBe('Bar 17')
    expect(tidyLabel('A')).toBe('A')
    expect(placeName('', 0)).toBe('Start')
    expect(placeName('', 3)).toBe('Setting 4')
  })

  it('says what a change asks of the feet', () => {
    const from = ALL_NATURAL
    expect(verdictOf(pedalChanges(from, { ...from, C: 'sharp', F: 'sharp' })).tone).toBe('')
    expect(verdictOf(pedalChanges(from, { ...from, E: 'flat', A: 'flat' })).tone).toBe('is-warn')
    expect(verdictOf(pedalChanges(from, { ...from, E: 'flat', A: 'flat', G: 'sharp' })).tone).toBe('is-bad')
  })

  it('finds the notes wanted that a setting lacks', () => {
    expect(missingNotes(ALL_NATURAL, [0, 1, 4])).toEqual([1])
    expect(missingNotes({ ...ALL_NATURAL, B: 'sharp', C: 'sharp' }, [0, 1])).toEqual([])
  })
})

describe('lever harp', () => {
  const tuning = tuningWithFlats(['B', 'E', 'A'])
  const strings = generateLeverHarpStrings(tuning)
  const set = (up: (letter: string, octave: number) => boolean) =>
    strings.map(string => ({ ...string, leverEngaged: up(string.baseNote[0], string.octave) }))

  it('keeps a key that was chosen, until the levers give another exactly', () => {
    // G major (E A B F up) with three of the five Cs raised: guessed, it would already be D major
    const some = set((letter, octave) => 'EABF'.includes(letter) || (letter === 'C' && octave <= 4))
    expect(leverPicture(some).general.C).toBe('sharp')
    expect(leverPicture(some, 1).general.C).toBe('natural')
    expect(leverPicture(some, 1).odd).toHaveLength(3)
    // Every C raised: that is D major whatever was chosen
    const all = set(letter => 'EABFC'.includes(letter))
    expect(leverPicture(all, 1).general.C).toBe('sharp')
    expect(leverPicture(all, 1).odd).toHaveLength(0)
  })

  it('names every string of a note that stands outside the key in all its octaves', () => {
    // G minor (B flat major's levers: A up), with every F raised for the leading note
    const minor = set(letter => letter === 'A' || letter === 'F')
    expect(oddStrings(minor, -2)).toBe('F♯2, F♯3, F♯4, F♯5, F♯6')
    expect(nameLeverSetting(minor, tuning, -2)).toBe('B♭ major · G minor, but F♯2, F♯3, F♯4, F♯5, F♯6')
  })

  it('writes a minor with a raised leading note in the key nearest it', () => {
    const keys = availableKeys(tuning)
    // G harmonic minor: B flat and E flat, with F sharp. Nearest is two flats, not one sharp.
    expect(nearestKey({ ...ALL_NATURAL, B: 'flat', E: 'flat', F: 'sharp' }, keys)).toBe(-2)
    // Something far from every key has none
    expect(nearestKey({ ...ALL_NATURAL, B: 'flat', E: 'flat', A: 'flat', F: 'sharp', C: 'sharp', G: 'sharp' }, keys)).toBeUndefined()
  })

  it('retunes to the nearest note where the new tuning cannot give the same', () => {
    const levers = strings.map(() => false)
    // Tuned in E flat with every lever down, then retuned in C: the flats cannot be had
    const { levers: after, lost } = retuneNearest(levers, tuning, tuningWithFlats([]))
    expect(lost).toBe(strings.filter(string => 'BEA'.includes(string.baseNote[0])).length)
    expect(after.every(up => up === false)).toBe(true)
    // And back the other way everything is kept
    const raised = strings.map(string => 'BEA'.includes(string.baseNote[0]))
    expect(retuneNearest(strings.map(() => false), tuningWithFlats([]), tuning)).toEqual({ levers: raised, lost: 0 })
  })
})

describe('what the third round of testing found', () => {
  const named = (pedals: Partial<Setting>, name?: string, notes: number[] = []) => ({ id: name ?? JSON.stringify(pedals), pedals: { ...ALL_NATURAL, ...pedals }, name, notes })

  it('stops a carried pedal at a setting that was set for something of its own', () => {
    const aMajor = { C: 'sharp', F: 'sharp', G: 'sharp' } as const
    const steps = [named({}), named({ F: 'sharp' }), named(aMajor, 'A major'), named(aMajor, 'A major')]
    const fixed = (step: typeof steps[number], i: number) => Boolean(step.name) && step.name !== steps[i - 1]?.name
    const { steps: after, reached, stopped } = carryPedals(steps, 0, { ...ALL_NATURAL, B: 'flat' }, fixed)
    expect(after.map(s => s.pedals.B)).toEqual(['flat', 'flat', 'natural', 'natural'])
    expect(reached).toBe(1)
    expect(stopped).toBe(2)
  })

  it('stops a carried pedal where it would take away a note a passage needs', () => {
    // The third setting needs F sharp (6): an F made natural earlier must not reach it
    const steps = [named({ F: 'sharp' }), named({ F: 'sharp' }), named({ F: 'sharp' }, undefined, [6])]
    const fixed = (step: typeof steps[number], _i: number, next: Setting) => missingNotes(next, step.notes).length > missingNotes(step.pedals, step.notes).length
    const { steps: after, stopped } = carryPedals(steps, 0, { ...ALL_NATURAL }, fixed)
    expect(after.map(s => s.pedals.F)).toEqual(['natural', 'natural', 'sharp'])
    expect(stopped).toBe(2)
  })

  it('stops a carried lever at a setting in a key of its own', () => {
    const none = Array.from({ length: 34 }, () => false)
    const steps = [{ levers: none, key: 0 }, { levers: none, key: 0 }, { levers: none, key: 2 }]
    const to = none.map((_, i) => i === 5)
    const { steps: after, stopped } = carryLevers(steps, 0, to, (step, i) => step.key !== steps[i - 1]?.key)
    expect(after.map(s => s.levers[5])).toEqual([true, true, false])
    expect(stopped).toBe(2)
  })

  it('drops what a score found, and a name, where the setting is no longer what they were about', () => {
    const timing = { verdict: 'tight' as const, seconds: 0.4 }
    interface Step { id: string; pedals: Setting; name?: string; timing?: { verdict: 'tight'; seconds: number } }
    const before: Step[] = [
      { id: 'a', pedals: { ...ALL_NATURAL }, name: 'C major' },
      { id: 'b', pedals: { ...ALL_NATURAL, F: 'sharp' as const }, timing, name: 'G major' },
      { id: 'c', pedals: { ...ALL_NATURAL, F: 'sharp' as const, C: 'sharp' as const }, timing }
    ]
    // The second setting has its C raised too: its own change is another, and so is the third's, which now moves nothing
    const after: Step[] = before.map(s => (s.id === 'b' ? { ...s, pedals: { ...s.pedals, C: 'sharp' } } : s))
    const same = (a: Step, b: Step) => JSON.stringify(a.pedals) === JSON.stringify(b.pedals)
    const settled = settle(before, after, pedalMoves, same)
    expect(settled.map(s => s.timing)).toEqual([undefined, undefined, undefined])
    expect(settled.map(s => s.name)).toEqual(['C major', undefined, undefined])
    // Nothing changed: everything is kept
    expect(settle(before, before, pedalMoves, same)).toEqual(before)
  })

  it('knows a wrong note in a glissando', () => {
    // B flat, D, F, A flat, C wanted; with F sharp the F string is a stranger
    const setting: Setting = { D: 'natural', C: 'natural', B: 'sharp', E: 'sharp', F: 'sharp', G: 'sharp', A: 'sharp' }
    expect(strayNotes(setting, [10, 2, 5, 8, 0])).toEqual(['F'])
    expect(strayNotes({ ...setting, F: 'natural' }, [10, 2, 5, 8, 0])).toEqual([])
  })

  it('reads "F F sharp" as two notes, and "F sharp" as one', () => {
    expect(readNotes('F F sharp A').notes).toEqual([5, 6, 9])
    expect(readNotes('F sharp A').notes).toEqual([6, 9])
    expect(readNotes('C C# D Eb Bb').notes).toEqual([0, 1, 2, 3, 10])
  })

  it('says what a score found as a clause, and counts in words', () => {
    expect(timingClause({ verdict: 'impossible', seconds: 0.164 })?.text).toBe('in the score there is no time for this')
    expect(timingClause({ verdict: 'tight', seconds: null })?.text).toBe('in the score this is hurried')
    expect(timingClause({ verdict: 'fine', seconds: 3 })).toBeNull()
    expect(some(1, 'lever')).toBe('one lever')
    expect(some(14, 'lever')).toBe('14 levers')
    expect(tidyLabel('b. 12')).toBe('Bar 12')
  })

  it('names a glissando as its notes were written', () => {
    const setting: Setting = { D: 'natural', C: 'natural', B: 'sharp', E: 'sharp', F: 'natural', G: 'sharp', A: 'sharp' }
    expect(nameSetting(setting)).toMatch(/^A♯ /)
    expect(nameSetting(setting, pc => (pc === 10 ? 'B♭' : undefined))).toMatch(/^B♭ /)
  })

  it('keeps what a score found about a change when a piece is saved and read again', () => {
    const piece = {
      ...emptyPiece(),
      pedalSteps: [
        { id: 'a', label: '', pedals: { ...ALL_NATURAL }, notes: [] },
        { id: 'b', label: 'Bar 5', pedals: { ...ALL_NATURAL, F: 'sharp' as const }, notes: [], timing: { verdict: 'impossible' as const, seconds: 0.36 } }
      ],
      leverSteps: [{ id: 'c', label: '', levers: [], name: 'D Dorian', key: 0, timing: { verdict: 'tight' as const, seconds: null } }]
    }
    const read = decodePiece(encodePiece(piece))!
    expect(read.pedalSteps[1].timing).toEqual({ verdict: 'impossible', seconds: 0.36 })
    expect(read.pedalSteps[0].timing).toBeUndefined()
    expect(read.leverSteps[0].timing).toEqual({ verdict: 'tight', seconds: null })
    expect(read.leverSteps[0].name).toBe('D Dorian')
  })
})
