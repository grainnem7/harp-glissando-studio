import { describe, it, expect } from 'vitest'
import { analysePart } from './analyse'
import { pitchName } from './playing'
import { ScoreNote, ScorePart, describePosition, describeRun, describeSpan, ordinal } from './types'
import { ACCIDENTALS, Accidental, Letter, settingToText } from '../theory/harp'

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** "C4", "F#5", "Bb3" -> a written note. */
function written(name: string): Pick<ScoreNote, 'midi' | 'letter' | 'accidental'> {
  const match = name.match(/^([A-G])(#|b)?(\d)$/)!
  const alter = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0
  return {
    midi: 12 * (Number(match[3]) + 1) + SEMITONE[match[1]] + alter,
    letter: match[1] as Letter,
    accidental: ACCIDENTALS[alter + 1] as Accidental
  }
}

/**
 * A part in 4/4 from a list of [start in quarters, duration, notes...]. A note
 * may carry a staff as "C4@2".
 */
function part(events: Array<[number, number, ...string[]]>, bpm = 120): ScorePart {
  const notes: ScoreNote[] = []
  let end = 0
  for (const [start, duration, ...names] of events) {
    for (const name of names) {
      const [pitch, staff] = name.split('@')
      notes.push({ ...written(pitch), start, duration, staff: staff ? Number(staff) : 1, bar: Math.floor(start / 4) })
    }
    end = Math.max(end, start + duration)
  }
  const bars = Array.from({ length: Math.max(1, Math.ceil(end / 4)) }, (_, i) => ({ number: String(i + 1), start: i * 4, length: 4, beat: 1 }))
  return { name: 'Harp', index: 0, twoStaves: notes.some(n => n.staff === 2), bars, notes, tempos: [{ at: 0, bpm }], tempoAssumed: false }
}

const scale = (names: string[], step = 1, start = 0): Array<[number, number, string]> =>
  names.map((name, i) => [start + i * step, step, name])

describe('pedalling a written part', () => {
  it('needs no pedal changes for a diatonic passage, and opens in its key', () => {
    const result = analysePart(part(scale(['Eb4', 'F4', 'G4', 'Ab4', 'Bb4', 'C5', 'D5', 'Eb5'])))
    expect(result.changes).toEqual([])
    expect(result.steps).toHaveLength(1)
    expect(settingToText(result.steps[0].setting)).toBe('D♮ C♮ B♭ | E♭ F♮ G♮ A♭')
    expect(result.issues).toEqual([])
  })

  it('finds the one pedal a modulation needs, and where', () => {
    // C major for two bars, then F♯ arrives in bar 3
    const result = analysePart(part([
      ...scale(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']),
      ...scale(['D5', 'E5', 'F#5', 'G5'], 1, 8)
    ]))
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0]).toMatchObject({ letter: 'F', from: 'natural', to: 'sharp', foot: 'right', by: 10 })
    // F was last played on beat 4 of bar 1 (position 3); F♯ is needed at position 10: 7 quarters at 120 = 3.5 s
    expect(result.changes[0].seconds).toBeCloseTo(3.5)
    expect(result.changes[0].verdict).toBe('fine')
    expect(result.steps.map(step => step.label)).toEqual(['Start', 'Bar 3, beat 3'])
    expect(settingToText(result.steps[1].setting)).toBe('D♮ C♮ B♮ | E♮ F♯ G♮ A♮')
  })

  it('sets pedals ahead of time when nothing is in the way', () => {
    // G major throughout: F♯ is set from the start, so no change is needed at all
    const result = analysePart(part(scale(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5'])))
    expect(result.changes).toEqual([])
    expect(result.steps[0].setting.F).toBe('sharp')
  })

  it('respells a chromatic neighbour note rather than moving a pedal twice', () => {
    // C, C♯, C quickly: playing C♯ as D♭ needs no pedal at all
    const result = analysePart(part(scale(['C4', 'C#4', 'C4', 'E4'], 0.5)))
    expect(result.changes).toEqual([])
    expect(result.respellings).toHaveLength(1)
    expect(result.respellings[0]).toMatchObject({ written: 'C♯', playAs: 'D♭' })
    expect(result.issues).toEqual([])
  })

  it('keeps the written spelling when it costs nothing', () => {
    const result = analysePart(part(scale(['C#4', 'D#4', 'E4', 'F#4', 'G#4', 'A4', 'B4'])))
    expect(result.respellings).toEqual([])
    expect(settingToText(result.steps[0].setting)).toBe('D♯ C♯ B♮ | E♮ F♯ G♯ A♮')
  })

  it('says when there is no time to move a pedal', () => {
    // Six neighbouring semitones never fit in one setting, so at this speed a pedal must move with no time
    const fast = part(scale(['C4', 'Db4', 'D4', 'Eb4', 'E4', 'F4', 'C4', 'Db4', 'D4', 'Eb4', 'E4', 'F4'], 0.25), 144)
    const result = analysePart(fast)
    expect(result.issues.some(issue => issue.kind === 'too-fast' && issue.severity === 'problem')).toBe(true)
  })

  it('calls a quick but possible change tight', () => {
    // F then F♯ three quarters of a second apart
    const result = analysePart(part([[0, 1, 'F4'], [1.5, 1, 'F#4'], [3, 1, 'G4'], [3.5, 0.5, 'E4']], 120))
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0].seconds).toBeCloseTo(0.75)
    expect(result.changes[0].verdict).toBe('tight')
    expect(result.issues.map(issue => issue.kind)).toEqual(['tight'])
  })

  it('notices when one foot has too much to do at once', () => {
    // All of E♭ major, then half a second later all of E major: every pedal but one has to move
    const result = analysePart(part([
      [0, 0.5, 'Eb4', 'F4', 'G4', 'Ab4', 'Bb4', 'C5', 'D5'],
      [0.5, 2, 'E4', 'F#4', 'G#4', 'A4', 'B4', 'C#5', 'D#5']
    ], 60))
    const right = result.changes.filter(change => change.foot === 'right')
    expect(right.length).toBeGreaterThanOrEqual(3)
    expect(right.some(change => change.crowded)).toBe(true)
    expect(result.issues.some(issue => issue.kind === 'crowded')).toBe(true)
  })

  it('would sooner hurry a pedal a little than cross two strings', () => {
    // Notes with no spelling at all. F♯ and G, then F (on the E string, as E♯, to spare the F pedal),
    // then E. The E could be F♭ with all the time in the world for the pedal: but then E♯ would lie
    // above F♭, the strings crossed under the fingers. E♮ on its own string, a little hurried, is better.
    const unspelled = part([[0, 0.5, 'F#4', 'G4'], [1, 0.5, 'F4'], [2.6, 1, 'E4']])
    for (const note of unspelled.notes) {
      delete note.letter
      delete note.accidental
    }
    const result = analysePart(unspelled)
    expect(result.steps.every(step => !(step.setting.E === 'sharp' && step.setting.F === 'flat'))).toBe(true)
    expect(result.changes.map(change => `${change.letter} ${change.to} ${change.verdict}`)).toEqual(['E natural tight'])
  })

  it('makes one step per place where pedals are needed', () => {
    const result = analysePart(part([
      ...scale(['C4', 'D4', 'E4', 'F4']),
      [8, 2, 'Bb4', 'Eb5'],
      [16, 2, 'F#4', 'C#5']
    ]))
    expect(result.steps.map(step => step.label)).toEqual(['Start', 'Bar 3', 'Bar 5'])
    // B♭ is set from the start, since no B is played before it; only E has to move
    expect(result.steps[0].setting.B).toBe('flat')
    expect(result.steps[1].changes.map(change => change.letter)).toEqual(['E'])
    expect(settingToText(result.steps[2].setting)).toBe('D♮ C♯ B♭ | E♭ F♯ G♮ A♮')
  })
})

describe('what the hands can play', () => {
  it('accepts a chord of four notes in each hand', () => {
    const result = analysePart(part([[0, 2, 'C3@2', 'G3@2', 'C4@2', 'E4@2', 'G4@1', 'C5@1', 'E5@1', 'G5@1']]))
    expect(result.issues).toEqual([])
  })

  it('flags more than four notes in one hand, and more than eight in all', () => {
    const five = analysePart(part([[0, 2, 'C4@1', 'D4@1', 'E4@1', 'G4@1', 'C5@1']]))
    expect(five.issues.map(issue => issue.kind)).toEqual(['hand-notes'])
    const nine = analysePart(part([[0, 2, 'C2@2', 'G2@2', 'C3@2', 'E3@2', 'G3@2', 'C4@1', 'E4@1', 'G4@1', 'C5@1']]))
    expect(nine.issues.some(issue => issue.kind === 'too-many' && issue.severity === 'problem')).toBe(true)
  })

  it('flags a stretch wider than a tenth in one hand, but not a tenth', () => {
    expect(analysePart(part([[0, 2, 'C4@1', 'E5@1']])).issues).toEqual([])
    expect(analysePart(part([[0, 2, 'C4@1', 'G5@1']])).issues.map(issue => issue.kind)).toEqual(['span'])
  })

  it('flags notes that can never sound together', () => {
    const result = analysePart(part([[0, 2, 'C4', 'C#4', 'D4', 'D#4', 'E4', 'F4']]))
    expect(result.issues[0]).toMatchObject({ kind: 'impossible', severity: 'problem' })
  })

  it('flags a note held across a pedal change on its own string', () => {
    // A long F is still sounding when F♯ arrives; E is also sounding, so F cannot be respelled E♯
    const result = analysePart(part([[0, 4, 'F3@2', 'E3@2'], [2, 1, 'F#4@1', 'G4@1']]))
    expect(result.issues.some(issue => issue.kind === 'ringing')).toBe(true)
  })

  it('does not hide a sounding note behind the string next door', () => {
    // E♭ is still sounding on the E string when E♮ arrives. The only honest way
    // round that is to play the E♭ on the D string, as D♯,
    // from the start, or the E♮ on the F string, as F♭. With D♮ and F♮ sounding in
    // the same chord there is no such way out.
    const result = analysePart(part([[0, 4, 'D3@2', 'Eb3@2', 'F3@2'], [3, 1, 'E5@1']]))
    expect(result.issues.some(issue => issue.kind === 'ringing')).toBe(true)
    expect(result.changes.map(change => change.letter)).toEqual(['E'])
    expect(result.changes[0]).toMatchObject({ from: 'flat', to: 'natural', ringing: true })
  })

  it('plays a long note on the neighbouring string to keep its own pedal free', () => {
    // The same without the D: E♭ is played as D♯ from the outset, and nothing has to move
    const result = analysePart(part([[0, 4, 'Eb3@2', 'G3@2'], [3, 1, 'E5@1']]))
    expect(result.changes).toEqual([])
    expect(result.respellings.map(r => `${r.written} as ${r.playAs}`)).toEqual(['E♭ as D♯'])
    expect(result.issues.some(issue => issue.kind === 'ringing')).toBe(false)
  })

  it('moves the pedal of a sounding string only when nothing else will do', () => {
    // G♯ arrives while A♭ still sounds below: it is played on the same string, so nothing moves
    const same = analysePart(part([[0, 4, 'Ab2@2'], [2, 1, 'G#4@1']]))
    expect(same.changes).toEqual([])
    expect(same.issues.some(issue => issue.kind === 'ringing')).toBe(false)
    // The note has stopped before the new one: an ordinary change, nothing ringing
    const stopped = analysePart(part([[0, 1, 'Eb3@2'], [3, 1, 'E5@1']]))
    expect(stopped.changes).toHaveLength(1)
    expect(stopped.changes[0].ringing).toBe(false)
  })

  it('reports a pedal change only between two uses of its strings', () => {
    // B♭ is not played until bar 2: the piece starts with it set, and nothing is listed as a change
    const result = analysePart(part([...scale(['C4', 'D4', 'E4', 'F4']), ...scale(['G4', 'A4', 'Bb4', 'C5'], 1, 4)]))
    expect(result.changes).toEqual([])
    expect(result.steps).toHaveLength(1)
    expect(result.steps[0].setting.B).toBe('flat')
  })

  it('flags notes outside the instrument', () => {
    const result = analysePart(part([[0, 1, 'A0@2'], [1, 1, 'C4@1']]))
    expect(result.issues.some(issue => issue.kind === 'range')).toBe(true)
  })

  it('groups a problem that recurs, listing where', () => {
    const result = analysePart(part([
      [0, 1, 'C4@1', 'D4@1', 'E4@1', 'G4@1', 'C5@1'],
      [4, 1, 'C4@1', 'D4@1', 'E4@1', 'G4@1', 'C5@1']
    ]))
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0].places.map(place => place.where)).toEqual(['bar 1', 'bar 2'])
  })

  it('handles a long part quickly', () => {
    const events: Array<[number, number, string]> = []
    const cycle = ['C4', 'E4', 'G4', 'Bb4', 'A4', 'F#4', 'D4', 'Eb4']
    for (let i = 0; i < 4000; i++) events.push([i * 0.5, 0.5, cycle[(i + Math.floor(i / 64)) % cycle.length]])
    const started = performance.now()
    const result = analysePart(part(events))
    expect(result.noteCount).toBe(4000)
    expect(performance.now() - started).toBeLessThan(5000)
  })
})

describe('what harpists say composers get wrong', () => {
  it('flags fast repetition of one string, and says whether a second string can help', () => {
    // Six quick E♭s: a neighbouring D string can be tuned D♯ to share them
    const withTwin = analysePart(part(scale(['Eb4', 'Eb4', 'Eb4', 'Eb4', 'Eb4', 'Eb4'], 0.25), 120))
    const repeated = withTwin.issues.find(issue => issue.kind === 'repeated')!
    expect(repeated.message).toContain('alternate between the two')
    // The advice names the pair of strings
    expect(repeated.places[0].where).toBe('bar 1 (E♭ with D♯)')
    // G natural has no enharmonic twin
    const noTwin = analysePart(part(scale(['G4', 'G4', 'G4', 'G4', 'G4', 'G4'], 0.25), 120))
    expect(noTwin.issues.find(issue => issue.kind === 'repeated')!.message).toContain('No second string')
    // At a gentle speed there is nothing to say
    expect(analysePart(part(scale(['G4', 'G4', 'G4', 'G4'], 1), 120)).issues).toEqual([])
  })

  it('flags the right hand sent below G2', () => {
    const result = analysePart(part([[0, 1, 'C2@1'], [1, 1, 'C3@2']]))
    expect(result.issues.map(issue => issue.kind)).toContain('right-hand-low')
    // With only one staff there are no hands to tell apart
    expect(analysePart(part([[0, 1, 'C2@1']])).issues.map(issue => issue.kind)).not.toContain('right-hand-low')
  })

  it('knows the lowest C and D strings have no pedal', () => {
    const once = analysePart(part([[0, 2, 'C1@2'], [2, 2, 'C4@1']]))
    expect(once.issues.find(issue => issue.kind === 'fixed-string')).toMatchObject({ severity: 'note' })
    // D and D flat cannot both be had from the D string in one piece: but the D flat is C sharp on the
    // C string below it, tuned sharp, if nothing else wants that string
    const twice = analysePart(part([[0, 2, 'D1@2'], [8, 2, 'Db1@2'], [10, 1, 'D4@1']]))
    expect(twice.issues.filter(issue => issue.kind === 'fixed-string').map(issue => issue.severity)).toEqual(['note', 'note'])
    expect(twice.respellings.map(r => `${r.writtenNote} as ${r.playAsNote}`)).toEqual(['D♭1 as C♯1'])
    expect(twice.strings.slice(0, 2)).toEqual([8, 7])
    // With the C string wanted as C natural as well, there is nowhere left for it
    const thrice = analysePart(part([[0, 2, 'D1@2'], [4, 2, 'C1@2'], [8, 2, 'Db1@2'], [10, 1, 'D4@1']]))
    const stuck = thrice.issues.find(issue => issue.kind === 'fixed-string' && issue.severity === 'problem')!
    expect(stuck.message).toContain('The D1 string is asked for D1 and D♭1')
  })

  it('flags harmonics outside the middle of the harp', () => {
    const low = part([[0, 2, 'C2@2'], [2, 2, 'E4@1']])
    low.notes[0].harmonic = true
    low.notes[1].harmonic = true
    const result = analysePart(low)
    const issue = result.issues.find(i => i.kind === 'harmonic-range')!
    // It says which note: the E4 in the same bar is within the range
    expect(issue.places.map(place => place.where)).toEqual(['bar 1 (C2)'])
  })

  it('gives one foot no more than it can do, where another string can take a note', () => {
    // E♭ to E♮ and F♮ to F♯ at once, half a second after both were played: two pedals for the right foot.
    // Played as D♯ or G♭ from the outset, a note needs no pedal moved at all.
    const result = analysePart(part([[0, 1, 'Eb4', 'F4'], [1, 1, 'E4', 'F#4'], [2, 2, 'A4']]))
    expect(result.issues.filter(issue => issue.kind === 'crowded' || issue.kind === 'too-fast')).toEqual([])
    expect(result.respellings.length).toBeGreaterThan(0)
    // Told to keep the spelling, it says what that costs, and that a respelling might help
    const kept = analysePart(part([[0, 1, 'Eb4', 'F4'], [1, 1, 'E4', 'F#4'], [2, 2, 'A4']]), { keepSpelling: true })
    expect(kept.respellings).toEqual([])
    expect(kept.changes.map(change => change.letter).sort()).toEqual(['E', 'F'])
    expect(kept.issues.some(issue => issue.kind === 'crowded')).toBe(true)
  })

  it('takes the harpist\'s speed into account', () => {
    // E beside the F and G beside the F♯: neither can be played on a neighbouring string instead
    const quick = part([[0, 1, 'E4', 'F4'], [1, 1, 'F#4', 'G4'], [2, 1, 'A4']], 120) // half a second
    expect(analysePart(quick).changes[0].verdict).toBe('tight')
    expect(analysePart(quick, { minimumSeconds: 0.7, comfortableSeconds: 1.5 }).issues.some(i => i.kind === 'too-fast')).toBe(true)
    expect(analysePart(quick, { minimumSeconds: 0.15, comfortableSeconds: 0.5 }).changes[0].verdict).toBe('fine')
  })
})

describe('a stretch no harpist could play', () => {
  // Two octaves of semitones, one every 0.03 seconds, each note left to ring; later, one change with no time for it
  const semitones = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const sweep: Array<[number, number, string]> = Array.from({ length: 25 }, (_, i) => [8 + i * 0.06, 0.5, `${semitones[i % 12]}${4 + Math.floor(i / 12)}`])
  const result = analysePart(part([[0, 1, 'C4'], ...sweep, [20, 0.1, 'E4', 'F4'], [20.1, 1, 'F#4', 'G4']]))

  it('is reported once, as a whole', () => {
    const runs = result.issues.filter(issue => issue.kind === 'chromatic-run')
    expect(runs).toHaveLength(1)
    expect(runs[0].severity).toBe('problem')
    expect(runs[0].message).toContain('seven strings to the octave')
    expect(runs[0].places).toHaveLength(1)
    expect(runs[0].places[0].where).toMatch(/^bar 3 \(\d+ pedal changes with no time for them\)$/)
    expect(runs[0].places[0].until).toBeGreaterThan(runs[0].places[0].at)
    expect(result.runs).toHaveLength(1)
    expect(result.runs[0].changes).toBeGreaterThanOrEqual(4)
  })

  it('says nothing more about the changes, the ringing notes or the spelling inside it', () => {
    const inside = (at: number) => at >= result.runs[0].from - 1e-6 && at <= result.runs[0].to + 1e-6
    for (const issue of result.issues) {
      if (issue.kind === 'chromatic-run') continue
      expect(issue.places.filter(place => inside(place.at))).toEqual([])
    }
    expect(result.respellings.filter(respelling => inside(respelling.at))).toEqual([])
    const within = result.changes.filter(change => inside(change.by))
    expect(within.length).toBeGreaterThanOrEqual(4)
    expect(within.every(change => change.inRun)).toBe(true)
  })

  it('still reports a single impossible change elsewhere in the ordinary way', () => {
    const single = result.issues.find(issue => issue.kind === 'too-fast')!
    expect(single.places.map(place => place.where)).toEqual(['bar 6 (F♯ in 0.05 s)'])
    expect(result.changes.find(change => change.by > 20)!.inRun).toBeFalsy()
  })

  it('does not take long over a part that is nothing but such runs', () => {
    const runs: Array<[number, number, string]> = Array.from({ length: 600 }, (_, i) => [i * 0.06, 0.5, `${semitones[i % 12]}${3 + (Math.floor(i / 12) % 3)}`])
    const started = performance.now()
    const swept = analysePart(part(runs))
    expect(performance.now() - started).toBeLessThan(2500)
    expect(swept.issues.filter(issue => issue.severity === 'problem').map(issue => issue.kind)).toEqual(['chromatic-run'])
  })
})

describe('a run of hurried changes', () => {
  it('is a problem for the foot that has three or more of them, though each alone is possible', () => {
    // A chromatic scale in semiquavers at crotchet = 60: a pedal every other note, each with exactly the least time
    const names = ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5']
    const result = analysePart(part(scale(names, 0.25), 60))
    expect(result.changes.filter(change => change.verdict === 'too-fast' || change.crowded)).toEqual([])
    const run = result.issues.find(issue => issue.kind === 'hurried-run')!
    expect(run.severity).toBe('problem')
    expect(run.message).toContain('right foot')
    expect(run.places.map(place => place.where)).toEqual(['bar 1, beat 2 (F♯, G♯, A♯)'])
    expect(result.changes.filter(change => change.hurriedRun).map(change => change.letter)).toEqual(['F', 'G', 'A'])
    // The left foot has only two, which stay as ordinary warnings
    expect(result.issues.find(issue => issue.kind === 'tight')!.places.map(place => place.where)).toEqual(['bar 1 (C♯ in 0.25 s)', 'bar 1 (D♯ in 0.25 s)'])
  })
})

describe('a glissando', () => {
  /** F, then a glissando from C4 to C6 over a bar's second half, then whatever follows. */
  const withGliss = (after: Array<[number, number, ...string[]]>, marked = true) => {
    const made = part([[0, 1, 'E4', 'F4'], [4, 2, 'C4'], ...after])
    if (marked) {
      made.notes.find(note => note.start === 4)!.gliss = 'start'
      made.notes.find(note => note.start === 6)!.gliss = 'stop'
    }
    return made
  }

  it('plays every string, so a change after it has only the time since it ended', () => {
    const after: Array<[number, number, ...string[]]> = [[6, 0.5, 'C6'], [6.5, 1, 'F#5', 'G5']]
    // Without the line, F was last played three seconds and more before the F sharp
    expect(analysePart(withGliss(after, false)).changes[0].seconds).toBeCloseTo(3.25)
    const result = analysePart(withGliss(after))
    expect(result.changes).toHaveLength(1)
    expect(result.changes[0]).toMatchObject({ letter: 'F', to: 'sharp', verdict: 'tight', afterGliss: true })
    expect(result.changes[0].seconds).toBeCloseTo(0.25)
    expect(result.issues.find(issue => issue.kind === 'tight')!.places[0].where).toBe('bar 2, beat 3 (F♯ in 0.25 s, counted from the end of the glissando)')
  })

  it('leaves no pedal free to move while it is under way', () => {
    // The glissando arrives on F sharp with G beside it: the F pedal would have to move during it
    const result = analysePart(withGliss([[6, 1, 'F#5', 'G5']]))
    expect(result.changes[0]).toMatchObject({ letter: 'F', to: 'sharp', duringGliss: true })
    expect(result.issues.find(issue => issue.kind === 'gliss-pedal')).toMatchObject({ severity: 'problem' })
    // Arriving on a note the setting already holds, there is nothing to say but what it will sound
    expect(analysePart(withGliss([[6, 1, 'F5', 'G5']])).issues.map(issue => issue.kind)).toEqual(['glissando'])
  })
})

describe('the lowest strings', () => {
  it('takes D sharp below the staff on the E string, which has a pedal', () => {
    const result = analysePart(part([[0, 2, 'D1@2'], [4, 2, 'D#1@2'], [6, 1, 'G4@1']]))
    expect(result.issues.filter(issue => issue.severity !== 'note')).toEqual([])
    expect(result.strings.slice(0, 2)).toEqual([8, 9])
    expect(result.steps[0].setting.E).toBe('flat')
    expect(result.respellings.map(r => `${r.writtenNote} as ${r.playAsNote}`)).toEqual(['D♯1 as E♭1'])
  })

  it('takes C sharp below the staff as D flat on the D string, if the C string is wanted as C', () => {
    const result = analysePart(part([[0, 2, 'C1@2'], [4, 2, 'C#1@2'], [6, 1, 'G4@1']]))
    expect(result.issues.filter(issue => issue.severity !== 'note')).toEqual([])
    expect(result.strings.slice(0, 2)).toEqual([7, 8])
    expect(result.respellings.map(r => `${r.writtenNote} as ${r.playAsNote}`)).toEqual(['C♯1 as D♭1'])
    // Each string is named by the note it is tuned to, with what was written if that was another name
    expect(result.issues.filter(issue => issue.kind === 'fixed-string').map(issue => issue.message.split('.')[0])).toEqual([
      'The C1 string is used, as C1', 'The D1 string is used, as D♭1 (written C♯1)'
    ])
  })
})

describe('a note written to sound until its pedal has to move', () => {
  it('has to be cut short, though the change seems to have plenty of time', () => {
    // E flat in the bass for a whole bar, then E natural in the treble on the next downbeat
    const result = analysePart(part([[0, 4, 'Eb2@2'], [4, 1, 'E5@1']]))
    expect(result.changes[0]).toMatchObject({ letter: 'E', verdict: 'fine', ringing: false, cutShort: true, held: 'E♭2' })
    expect(result.changes[0].silence).toBeCloseTo(0)
    const issue = result.issues.find(found => found.kind === 'cut-short')!
    expect(issue.severity).toBe('warning')
    expect(issue.places.map(place => place.where)).toEqual(['bar 2 (E♭2 sounds right up to the E♮)'])
  })

  it('is left alone when it stops in good time, or when its own string is plucked again', () => {
    // Stopped half a second before
    const stopped = analysePart(part([[0, 3, 'Eb2@2'], [4, 1, 'E5@1']]))
    expect(stopped.changes[0].cutShort).toBe(false)
    expect(stopped.changes[0].silence).toBeCloseTo(0.5)
    expect(stopped.issues).toEqual([])
    // F then F sharp on the very same string: the finger that plucks the F sharp stops the F
    const same = analysePart(part([[0, 2, 'F4'], [2, 1, 'F#4']]))
    expect(same.changes[0]).toMatchObject({ letter: 'F', cutShort: false })
    expect(same.issues.map(issue => issue.kind)).toEqual([])
  })
})

describe('saying which note', () => {
  it('gives respellings with their octaves', () => {
    const result = analysePart(part(scale(['C4', 'C#4', 'C4', 'E4'], 0.5)))
    expect(result.respellings[0]).toMatchObject({ written: 'C♯', playAs: 'D♭', writtenNote: 'C♯4', playAsNote: 'D♭4' })
    // The octave goes with the letter: middle C played on the B string is B sharp 3, and the B below it on the C string is C flat 4
    expect(pitchName('B', 'sharp', 60)).toBe('B♯3')
    expect(pitchName('C', 'flat', 59)).toBe('C♭4')
    const low = analysePart(part([[0, 1, 'C4', 'Cb4']]))
    expect(['C4 as B♯3', 'C♭4 as B3']).toContain(low.respellings.map(r => `${r.writtenNote} as ${r.playAsNote}`).join())
  })

  it('names the notes of a chord that clash, and no others', () => {
    // G, A flat and A want three strings where there are two; the C and E above are innocent
    const result = analysePart(part([[0, 2, 'G3', 'Ab3', 'A3', 'C4', 'E4']]))
    expect(result.issues[0].kind).toBe('impossible')
    expect(result.issues[0].places[0].where).toBe('bar 1 (G3 A♭3 A3)')
  })

  it('offers a second string for a repeated note only if that string is free', () => {
    // Quick E flats with D natural among them: the D string cannot be tuned to D sharp to share the work
    const busy = analysePart(part(scale(['Eb4', 'Eb4', 'Eb4', 'D4', 'Eb4', 'Eb4', 'Eb4'], 0.25), 120))
    const repeated = busy.issues.find(issue => issue.kind === 'repeated')!
    expect(repeated.message).toContain('No second string')
    expect(repeated.places[0].where).toBe('bar 1 (E♭)')
  })

  it('points at the note to respell, not at the hurried pedal it would spare', () => {
    // G sharp, then G natural half a second later: written as A flat, the G sharp would need no pedal
    const result = analysePart(part([[0, 1, 'C4'], [2, 1, 'G#4'], [3, 1, 'G4'], [4, 1, 'C5']]))
    expect(result.changes.map(change => `${change.letter} ${change.to} ${change.where}`)).toEqual(['G natural bar 1, beat 4'])
    expect(result.issues.find(issue => issue.kind === 'easier')!.places.map(place => place.where)).toEqual([
      'bar 1, beat 3 (G♯4 as A♭: no hurry then for G♮ at bar 1, beat 4)'
    ])
  })
})

describe('bars that cannot be found by their number', () => {
  // Five bars numbered 1, 2, nothing, 1 and 2: a bar with no number, and a second movement that starts again from 1
  const made = part([...scale(['C4', 'D4', 'E4', 'F4']), [9, 1, 'F#4'], [12, 1, 'F4'], [16, 1, 'G4']])
  made.bars.forEach((bar, index) => {
    bar.number = ['1', '2', '', '1', '2'][index]
  })

  it('are named by their place in the part as well', () => {
    expect(describePosition(made, 0)).toBe('bar 1')
    expect(describePosition(made, 5)).toBe('bar 2, beat 2')
    expect(describePosition(made, 9)).toBe('bar with no number (the 3rd bar), beat 2')
    expect(describePosition(made, 12)).toBe('bar 1 (the 4th bar)')
    expect(describePosition(made, 18)).toBe('bar 2 (the 5th bar), beat 3')
    expect(describeSpan(made, 9, 13)).toBe('bars with no number (the 3rd bar) to 1 (the 4th bar)')
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal).join(' ')).toBe('1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 101st 111th')
  })

  it('so that every step of the chart and every finding can be found', () => {
    const result = analysePart(made)
    expect(result.steps.map(step => step.label)).toEqual(['Start', 'Bar with no number (the 3rd bar), beat 2', 'Bar 1 (the 4th bar)'])
    expect(result.steps.map(step => step.bar)).toEqual([undefined, 'with no number (the 3rd bar)', '1 (the 4th bar)'])
    expect(describeRun(result.steps.slice(1))).toBe('Bars with no number (the 3rd bar) to 1 (the 4th bar)')
    expect(result.changes.map(change => change.where)).toEqual(['bar with no number (the 3rd bar), beat 2', 'bar 1 (the 4th bar)'])
  })

  it('and a bar played twice through a repeat is still one bar', () => {
    // Bars 1 and 2 played twice, as following a repeat lays them out: the second time is the same bar, not a second bar 1
    const repeated = part([...scale(['C4', 'D4', 'E4', 'F4']), [8, 1, 'G4'], [12, 1, 'A4']])
    repeated.bars.forEach((bar, index) => {
      bar.number = ['1', '2', '1', '2'][index]
      bar.written = index % 2
      bar.pass = index < 2 ? 1 : 2
    })
    expect(describePosition(repeated, 8)).toBe('bar 1, 2nd time')
    expect(describePosition(repeated, 13)).toBe('bar 2, beat 2, 2nd time')
  })
})
