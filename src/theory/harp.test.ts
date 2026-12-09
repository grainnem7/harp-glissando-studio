import { describe, it, expect } from 'vitest'
import {
  ALL_NATURAL,
  LETTERS,
  PITCH_SET_TYPES,
  Setting,
  assessPedalChange,
  changesToText,
  doublings,
  enumerateSettings,
  findSettings,
  nameSetting,
  pedalChanges,
  pitchSet,
  pitchSetType,
  planPedals,
  totalPedalMoves,
  settingCode,
  settingFromCode,
  settingToText,
  smallestConflict,
  solveForNotes,
  soundingSet
} from './harp'

const setting = (changes: Partial<Setting>): Setting => ({ ...ALL_NATURAL, ...changes })
const type = (id: string) => pitchSetType(id)!

describe('settings', () => {
  it('writes a setting the way harpists do, left foot | right foot', () => {
    expect(settingToText(setting({ C: 'sharp', B: 'flat', E: 'flat', F: 'sharp' }))).toBe('D♮ C♯ B♭ | E♭ F♯ G♮ A♮')
  })

  it('round-trips through its compact code', () => {
    for (const s of enumerateSettings()) {
      expect(settingFromCode(settingCode(s))).toEqual(s)
    }
    expect(settingFromCode('nonsense')).toBeNull()
  })

  it('enumerates all 2187 pedal settings', () => {
    const all = enumerateSettings()
    expect(all).toHaveLength(2187)
    expect(new Set(all.map(settingCode)).size).toBe(2187)
  })

  it('finds strings doubled at the same pitch', () => {
    expect(doublings(ALL_NATURAL)).toEqual([])
    // C♭ sounds the same as B♮, E♯ the same as F♮
    const doubled = doublings(setting({ C: 'flat', E: 'sharp' }))
    expect(doubled.map(d => d.letters)).toEqual([['C', 'B'], ['E', 'F']])
    expect(soundingSet(setting({ C: 'flat', E: 'sharp' }))).toHaveLength(5)
  })
})

describe('naming', () => {
  it('names scales by how the strings spell them', () => {
    expect(nameSetting(ALL_NATURAL)).toBe('C major · A minor')
    expect(nameSetting(setting({ B: 'flat', E: 'flat', A: 'flat' }))).toBe('E♭ major · C minor')
    expect(nameSetting(setting({ F: 'sharp', C: 'sharp', G: 'sharp', D: 'sharp', A: 'sharp', E: 'sharp' }))).toBe('F♯ major · D♯ minor')
    expect(nameSetting(setting({ G: 'sharp' }))).toBe('A harmonic minor')
  })

  it('names chord glissando settings', () => {
    // D♯ C♮ B♯ | E♭ F♯ G♭ A♮: the classic diminished 7th glissando
    expect(nameSetting(setting({ D: 'sharp', B: 'sharp', E: 'flat', F: 'sharp', G: 'flat' }))).toBe('Diminished 7th chord')
    expect(nameSetting(setting({ B: 'flat', F: 'sharp', G: 'sharp', A: 'sharp' }))).toBe('Whole-tone scale')
  })

  it('returns null for settings that are not a common scale or chord', () => {
    expect(nameSetting(setting({ D: 'sharp', A: 'flat' }))).toBeNull()
  })
})

describe('changing pedals', () => {
  it('lists the pedals that move, with their foot', () => {
    const changes = pedalChanges(ALL_NATURAL, setting({ B: 'flat', E: 'flat', A: 'flat' }))
    expect(changes.map(c => `${c.foot}:${c.letter}`)).toEqual(['left:B', 'right:E', 'right:A'])
    expect(changesToText(changes)).toBe('L: B♭ · R: E♭ A♭')
  })

  it('counts movements per foot, since each foot moves one pedal at a time', () => {
    expect(assessPedalChange(pedalChanges(ALL_NATURAL, ALL_NATURAL)).difficulty).toBe('none')
    // One pedal each foot: simultaneous
    expect(assessPedalChange(pedalChanges(ALL_NATURAL, setting({ B: 'flat', E: 'flat' })))).toMatchObject({ movements: 1, difficulty: 'easy' })
    // Two on the right foot
    expect(assessPedalChange(pedalChanges(ALL_NATURAL, setting({ E: 'flat', A: 'flat' })))).toMatchObject({ movements: 2, difficulty: 'moderate' })
    // Three on the left foot
    expect(assessPedalChange(pedalChanges(ALL_NATURAL, setting({ D: 'flat', C: 'sharp', B: 'flat' })))).toMatchObject({ left: 3, movements: 3, difficulty: 'hard' })
  })
})

describe('finding settings for a scale or chord', () => {
  it('every exact result sounds exactly the requested notes', () => {
    for (const t of PITCH_SET_TYPES) {
      for (let root = 0; root < 12; root++) {
        const target = pitchSet(root, t)
        for (const found of findSettings(target).exact) {
          expect(soundingSet(found.setting)).toEqual(target)
        }
      }
    }
  })

  it('finds every major and natural minor scale', () => {
    for (let root = 0; root < 12; root++) {
      expect(findSettings(pitchSet(root, type('major'))).exact.length).toBeGreaterThan(0)
      expect(findSettings(pitchSet(root, type('minor'))).exact.length).toBeGreaterThan(0)
    }
  })

  it('finds the three diminished 7th glissandi and both whole-tone scales', () => {
    for (let root = 0; root < 3; root++) {
      expect(findSettings(pitchSet(root, type('diminished-7'))).exact.length).toBeGreaterThan(0)
    }
    expect(findSettings(pitchSet(0, type('whole-tone'))).exact.length).toBeGreaterThan(0)
    expect(findSettings(pitchSet(1, type('whole-tone'))).exact.length).toBeGreaterThan(0)
  })

  it('reports the nearest settings when a pure glissando is impossible', () => {
    // No pedal setting sounds only C, E and G♯: the D string has nowhere to go
    const { exact, near } = findSettings(pitchSet(0, type('augmented-triad')))
    expect(exact).toEqual([])
    expect(near.length).toBeGreaterThan(0)
    for (const found of near) {
      expect(found.extras.length).toBe(near[0].extras.length)
      expect(soundingSet(found.setting)).toEqual(expect.arrayContaining([0, 4, 8]))
    }
  })

  it('puts the setting needing fewest pedal changes first', () => {
    const from = setting({ F: 'sharp' }) // G major
    const [best] = findSettings(pitchSet(2, type('major')), { from }).exact // D major
    expect(best.moves).toBe(1)
    expect(best.setting).toEqual(setting({ F: 'sharp', C: 'sharp' }))
  })
})

describe('checking a passage', () => {
  it('needs no change when the notes are already there', () => {
    expect(solveForNotes([0, 4, 7], { from: ALL_NATURAL })[0].moves).toBe(0)
  })

  it('suggests the cheapest way to add a note', () => {
    // C major plus a B♭: one pedal (B♭, or A♯)
    const [best] = solveForNotes([0, 4, 7, 10], { from: ALL_NATURAL })
    expect(best.moves).toBe(1)
    expect(soundingSet(best.setting)).toContain(10)
  })

  it('allows five neighbouring semitones but not six', () => {
    expect(smallestConflict([0, 1, 2, 3, 4])).toBeNull()
    expect(solveForNotes([0, 1, 2, 3, 4]).length).toBeGreaterThan(0)
    expect(solveForNotes([0, 1, 2, 3, 4, 5])).toEqual([])
    expect(smallestConflict([0, 1, 2, 3, 4, 5])).not.toBeNull()
  })

  it('finds the smallest group of notes that cannot coexist', () => {
    // D can only be played on the D string, so D♭/C♯, D and D♯/E♭ ... are fine (C♯, D, E♭),
    // but eight different notes never fit on seven strings
    const eight = [0, 2, 4, 5, 7, 9, 11, 1]
    const conflict = smallestConflict(eight)!
    expect(conflict.length).toBeLessThanOrEqual(8)
    expect(solveForNotes(conflict)).toEqual([])
  })

  it('uses only the letters given', () => {
    expect(LETTERS).toHaveLength(7)
  })
})

describe('planning the pedals for a piece', () => {
  const type7 = (id: string) => pitchSetType(id)!

  it('gives every passage its notes', () => {
    const passages = [
      { required: pitchSet(0, type7('major')), current: ALL_NATURAL },
      { required: pitchSet(7, type7('dominant-7')), current: ALL_NATURAL },
      { required: pitchSet(9, type7('minor')), current: ALL_NATURAL },
      { required: [1, 4, 8], current: ALL_NATURAL }
    ]
    const plan = planPedals(passages)!
    expect(plan).toHaveLength(4)
    plan.forEach((s, i) => {
      expect(soundingSet(s)).toEqual(expect.arrayContaining(passages[i].required))
    })
  })

  it('does not move pedals that need not move', () => {
    // C major, then a passage using only C E G: nothing has to change
    const plan = planPedals([
      { required: pitchSet(0, type7('major')), current: ALL_NATURAL },
      { required: [0, 4, 7], current: setting({ D: 'sharp', A: 'flat' }) }
    ])!
    expect(plan[0]).toEqual(ALL_NATURAL)
    expect(totalPedalMoves(plan)).toBe(0)
  })

  it('looks ahead: an early choice is made to save changes later', () => {
    // Passage 1 needs only C and G. Passage 2 is E♭ major. The best opening is
    // already E♭ major (it has C and G), so there is nothing to change at all.
    const plan = planPedals([
      { required: [0, 7], current: ALL_NATURAL },
      { required: pitchSet(3, type7('major')), current: ALL_NATURAL }
    ])!
    expect(totalPedalMoves(plan)).toBe(0)
    expect(soundingSet(plan[0])).toEqual(pitchSet(3, type7('major')))
  })

  it('never does worse than taking each passage on its own', () => {
    const passages = [
      { required: pitchSet(2, type7('major')), current: ALL_NATURAL },
      { required: pitchSet(10, type7('major')), current: ALL_NATURAL },
      { required: pitchSet(4, type7('harmonic-minor')), current: ALL_NATURAL },
      { required: pitchSet(5, type7('major')), current: ALL_NATURAL }
    ]
    const plan = planPedals(passages)!
    // Greedy: for each passage, the setting nearest the previous one
    const greedy: Setting[] = []
    passages.forEach((p, i) => {
      greedy.push(solveForNotes(p.required, { from: i === 0 ? ALL_NATURAL : greedy[i - 1] })[0].setting)
    })
    expect(totalPedalMoves(plan)).toBeLessThanOrEqual(totalPedalMoves(greedy))
  })

  it('keeps a passage with no notes listed exactly as it is', () => {
    const fixed = setting({ F: 'sharp', C: 'sharp' })
    const plan = planPedals([
      { required: [], current: fixed },
      { required: [0, 4, 7], current: ALL_NATURAL }
    ])!
    expect(plan[0]).toEqual(fixed)
  })

  it('reports a passage that cannot be played in one setting', () => {
    expect(planPedals([{ required: [0, 1, 2, 3, 4, 5], current: ALL_NATURAL }])).toBeNull()
  })

  it('plans a long piece quickly', () => {
    const passages = Array.from({ length: 24 }, (_, i) => ({ required: [i % 12, (i * 5) % 12], current: ALL_NATURAL }))
    const started = performance.now()
    expect(planPedals(passages)).toHaveLength(24)
    expect(performance.now() - started).toBeLessThan(4000)
  })
})
