import { describe, it, expect } from 'vitest'
import { analyseLeverPart } from './analyseLever'
import { ScoreNote, ScorePart } from './types'
import { ACCIDENTALS, Accidental, Letter } from '../theory/harp'
import { DEFAULT_TUNING, LEVER_TUNINGS, tuningWithFlats } from '../theory/levers'

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

function part(events: Array<[number, number, ...string[]]>, bpm = 120): ScorePart {
  const notes: ScoreNote[] = []
  let end = 0
  for (const [start, duration, ...names] of events) {
    for (const name of names) {
      const [pitch, staff] = name.split('@')
      const m = pitch.match(/^([A-G])(#|b)?(\d)$/)!
      const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0
      notes.push({
        start, duration, staff: staff ? Number(staff) : 1, bar: Math.floor(start / 4),
        midi: 12 * (Number(m[3]) + 1) + SEMITONE[m[1]] + alter,
        letter: m[1] as Letter,
        accidental: ACCIDENTALS[alter + 1] as Accidental
      })
    }
    end = Math.max(end, start + duration)
  }
  const bars = Array.from({ length: Math.max(1, Math.ceil(end / 4)) }, (_, i) => ({ number: String(i + 1), start: i * 4, length: 4, beat: 1 }))
  return { name: 'Harp', index: 0, twoStaves: notes.some(n => n.staff === 2), bars, notes, tempos: [{ at: 0, bpm }], tempoAssumed: false }
}

const scale = (names: string[], step = 1, start = 0): Array<[number, number, string]> => names.map((name, i) => [start + i * step, step, name])
const Eb = DEFAULT_TUNING.open
const C = LEVER_TUNINGS.find(t => t.id === 'C')!.open

describe('a written part on a lever harp', () => {
  it('needs no levers for the key the harp is tuned in', () => {
    const result = analyseLeverPart(part(scale(['Eb3', 'F3', 'G3', 'Ab3', 'Bb3', 'C4', 'D4', 'Eb4'])), Eb)
    expect(result.flips).toEqual([])
    expect(result.steps[0].levers.some(Boolean)).toBe(false)
    expect(result.issues).toEqual([])
  })

  it('starts with the levers a key needs already up', () => {
    // G major on an E♭ harp: E, A, B and F levers up with nothing to flip. The octaves
    // the part never plays are set the same way, so the whole harp is in G major:
    // 34 strings from C2 have five each of E, F and A, and four Bs
    const result = analyseLeverPart(part(scale(['G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F#4', 'G4'])), Eb)
    expect(result.flips).toEqual([])
    const up = result.steps[0].levers
    expect(up.filter(Boolean)).toHaveLength(19)
    // Strings run C D E F G A B from C2: every E, F, A and B is up, nothing else
    expect(up.every((lever, string) => lever === [2, 3, 5, 6].includes(string % 7))).toBe(true)
  })

  it('finds a lever that has to be flipped, on one string only', () => {
    // F natural, then F sharp two bars later, in one octave
    const result = analyseLeverPart(part([[0, 1, 'F4'], [1, 1, 'G4'], [8, 1, 'F#4'], [9, 1, 'F5']]), Eb)
    expect(result.flips).toHaveLength(1)
    expect(result.flips[0]).toMatchObject({ name: 'F4 to F♯', up: true, where: 'bar 3', verdict: 'fine' })
    expect(result.flips[0].seconds).toBeCloseTo(4)
    expect(result.steps.map(step => step.label)).toEqual(['Start', 'Bar 3'])
    // F5 is a different string and stays as it was
    expect(result.steps[1].levers.filter(Boolean)).toHaveLength(1)
  })

  it('says when there is no time to flip, and when a flip is tight', () => {
    const fast = analyseLeverPart(part([[0, 0.5, 'F4'], [0.5, 0.5, 'F#4']], 120), Eb)
    expect(fast.issues[0]).toMatchObject({ kind: 'too-fast', severity: 'problem' })
    const tight = analyseLeverPart(part([[0, 1, 'F4'], [3, 1, 'F#4']], 120), Eb) // 1.5 seconds
    expect(tight.issues.map(issue => issue.kind)).toEqual(['tight'])
  })

  it('says "at once" of a string wanted in both positions at the same moment, not "in 0 s"', () => {
    // D and D sharp together, then D, E flat and E natural together: the E string cannot be both
    const result = analyseLeverPart(part([[0, 2, 'D4', 'D#4'], [2, 2, 'D4', 'Eb4', 'E4']]), Eb)
    const tooFast = result.issues.find(issue => issue.kind === 'too-fast')!
    expect(tooFast.places.map(place => place.where)).toEqual(['bar 1, beat 3 (E4 to E♮ at once)'])
  })

  it('notices when the left hand has no free moment to flip', () => {
    // Three seconds to flip, but the lower staff plays every half second throughout
    const busy: Array<[number, number, string]> = Array.from({ length: 12 }, (_, i) => [i * 0.5, 0.5, 'C3@2'] as [number, number, string])
    const result = analyseLeverPart(part([[0, 1, 'F4@1'], ...busy, [6, 1, 'F#4@1']], 120), Eb)
    expect(result.issues.map(issue => issue.kind)).toContain('hand-busy')
    // With the left hand resting, there is nothing to remark on
    const free = analyseLeverPart(part([[0, 1, 'F4@1'], [0, 1, 'C3@2'], [6, 1, 'F#4@1']], 120), Eb)
    expect(free.issues).toEqual([])
  })

  it('plays a note on the neighbouring string when its own cannot sound it, and says how to write it', () => {
    // D flat on an E♭ harp: the D string gives D and D♯ only, but the C string raised is C♯
    const result = analyseLeverPart(part([[0, 1, 'Db4'], [1, 1, 'Eb4']]), Eb)
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0]).toMatchObject({ kind: 'respell', severity: 'note' })
    // The note is named with its octave
    expect(result.issues[0].places[0].where).toBe('bar 1 (D♭4 as C♯)')
    // Tuned in C there are no flats: B flat is the A string raised
    expect(analyseLeverPart(part([[0, 1, 'Bb3']]), C).issues[0].places[0].where).toBe('bar 1 (B♭3 as A♯)')
  })

  it('flags notes the tuning cannot reach at all', () => {
    // An odd tuning with D flat and E natural: nothing sounds E♭
    const odd = tuningWithFlats(['D'])
    const result = analyseLeverPart(part([[0, 1, 'Eb4'], [1, 1, 'F4']]), odd)
    expect(result.issues[0]).toMatchObject({ kind: 'not-in-tuning', severity: 'problem' })
    expect(result.issues[0].places[0].where).toBe('bar 1 (E♭)')
  })

  it('cannot have one string in both positions at once', () => {
    // F and F♯ in the same octave together: the G string cannot help
    const result = analyseLeverPart(part([[0, 2, 'F4', 'F#4']]), Eb)
    expect(result.issues[0]).toMatchObject({ kind: 'too-fast', severity: 'problem' })
  })

  it('notices a string still sounding when its lever has to be flipped', () => {
    // A long F in the bass, and F♯ wanted on that same string before it is written to stop
    const held = analyseLeverPart(part([[0, 12, 'F3@2'], [8, 2, 'F#3@1']]), Eb)
    expect(held.flips).toHaveLength(1)
    expect(held.flips[0].ringing).toBe(true)
    expect(held.issues.some(issue => issue.kind === 'ringing' && issue.severity === 'warning')).toBe(true)
    // The same with the F stopped first: nothing to say
    const stopped = analyseLeverPart(part([[0, 4, 'F3@2'], [8, 2, 'F#3@1']]), Eb)
    expect(stopped.flips[0].ringing).toBe(false)
    expect(stopped.issues.some(issue => issue.kind === 'ringing')).toBe(false)
  })

  it('flags notes off the ends of the instrument and wide stretches', () => {
    const result = analyseLeverPart(part([[0, 1, 'A1@2'], [1, 1, 'C4@1', 'G5@1']]), Eb)
    expect(result.issues.map(issue => issue.kind).sort()).toEqual(['range', 'span'])
  })
})

describe('the hand that flips the levers', () => {
  /** A lower staff that plays every half second from `from` to `to` (in quarter notes at 120). */
  const busy = (from: number, to: number): Array<[number, number, string]> =>
    Array.from({ length: Math.round(to - from) }, (_, i) => [from + i, 1, 'C3@2'] as [number, number, string])

  it('needs a rest of the lower staff for each lever, one at a time', () => {
    // Two levers wanted (B natural and F sharp, which no other string can give), and the lower staff
    // plays without a break but for one gap of a second
    const events: Array<[number, number, ...string[]]> = [[0, 1, 'Bb4@1'], [1, 1, 'F4@1'], ...busy(0, 7), ...busy(8, 14), [12, 1, 'B4@1'], [13, 1, 'F#4@1']]
    const result = analyseLeverPart(part(events), Eb)
    expect(result.flips.map(flip => `${flip.name}: ${flip.verdict}${flip.handBusy ? ', no rest for it' : ''}`)).toEqual([
      'B4 to B♮: tight, no rest for it', 'F4 to F♯: tight'
    ])
    // The one there is room for has the second that the gap gives it; the other has nothing
    expect(result.flips.map(flip => flip.seconds)).toEqual([0, 1])
    const issue = result.issues.find(found => found.kind === 'hand-busy')!
    expect(issue.severity).toBe('problem')
    expect(issue.places.map(place => place.where)).toEqual(['bar 4 (B4 to B♮)'])
    // With a second gap there is a rest for each
    const roomy: Array<[number, number, ...string[]]> = [[0, 1, 'Bb4@1'], [1, 1, 'F4@1'], ...busy(0, 3), ...busy(5, 7), ...busy(8, 14), [12, 1, 'B4@1'], [13, 1, 'F#4@1']]
    expect(analyseLeverPart(part(roomy), Eb).issues.filter(found => found.severity === 'problem')).toEqual([])
  })

  it('calls a lower staff with no rest long enough a problem, not something to look at', () => {
    const result = analyseLeverPart(part([[0, 1, 'F4@1'], ...busy(0, 12), [10, 1, 'F#4@1']]), Eb)
    expect(result.flips[0]).toMatchObject({ handBusy: true, seconds: 0, window: 5 })
    expect(result.issues.find(found => found.kind === 'hand-busy')).toMatchObject({ severity: 'problem' })
  })

  it('gives each lever its share of the time, not the whole of it', () => {
    // Four levers, all free from the first bar and all wanted at the start of the third: four seconds between them
    const result = analyseLeverPart(part([[0, 1, 'Eb3@2', 'Bb3@2', 'Eb4@1', 'Bb4@1'], [8, 1, 'E3@2', 'B3@2', 'E4@1', 'B4@1']]), C_FLAT_FREE)
    expect(result.flips).toHaveLength(4)
    for (const flip of result.flips) {
      expect(flip.window).toBeCloseTo(4)
      expect(flip.seconds).toBeCloseTo(1)
      expect(flip.verdict).toBe('tight')
    }
    expect(result.issues.map(issue => issue.kind)).toEqual(['tight'])
    expect(result.issues[0].places[0].where).toBe('bar 3 (E3 to E♮ in 1.0 s)')
    // A lever that is alone has the whole time between the two playings of its string
    const alone = analyseLeverPart(part([[0, 1, 'F4'], [8, 1, 'F#4']]), Eb)
    expect(alone.flips[0]).toMatchObject({ seconds: 4, window: 4, verdict: 'fine' })
  })
})

// A tuning with nothing that could take E flat or B flat but their own strings: D natural only, A natural only
const C_FLAT_FREE = tuningWithFlats(['E', 'B', 'D', 'A'])

describe('other things the lever harp is told', () => {
  it('says which note to respell where that would take the hurry out of a flip', () => {
    // D, then D sharp a second and a half later: as E flat it is the E string as tuned, and no lever moves
    const result = analyseLeverPart(part([[0, 1, 'D4'], [1, 1, 'F4'], [2, 1, 'G4'], [3, 1, 'D#4'], [4, 4, 'G4']]), Eb)
    expect(result.flips.map(flip => `${flip.name} ${flip.verdict}`)).toEqual(['D4 to D♯ tight'])
    const easier = result.issues.find(issue => issue.kind === 'easier')!
    expect(easier.severity).toBe('note')
    expect(easier.places.map(place => place.where)).toEqual(['bar 1, beat 4 (D♯4 as E♭: no hurry then for D4 to D♯ at bar 1, beat 4)'])
    // The levers given keep the spelling all the same
    expect(result.respellings).toEqual([])
  })

  it('starts a string the part never plays as the key has it, not as one odd note has another octave', () => {
    // F sharp once at the outset in one octave, then F natural everywhere: the F strings never played start natural
    const result = analyseLeverPart(part([[0, 1, 'F#4'], [4, 1, 'F3'], [5, 1, 'F5'], [6, 1, 'F3'], [8, 1, 'F4'], [9, 1, 'F5']]), Eb)
    const fStrings = result.steps[0].levers.map((up, string) => (string % 7 === 3 ? up : null)).filter(up => up !== null)
    // F2, F3, F4, F5, F6: only the F4 string is up
    expect(fStrings).toEqual([false, false, true, false, false])
  })

  it('sets the strings never played in the key the part opens in, not that of a later passage', () => {
    // A tune in E flat (B flat and E flat), then B natural and E natural in it, and bass notes first played natural
    const result = analyseLeverPart(part([
      [0, 1, 'G4'], [1, 1, 'Bb4'], [2, 1, 'Eb5'], [3, 1, 'D5'],
      [8, 1, 'B4'], [9, 1, 'B3'], [10, 1, 'E5'], [11, 1, 'E3'], [12, 1, 'B5'], [13, 1, 'E4']
    ]), Eb)
    expect(result.flips.map(flip => flip.name)).toEqual(['B4 to B♮', 'E5 to E♮'])
    // The harp starts in E flat major, but for the strings first played natural: E3, B3, E4 and B5
    // (the strings count from C2). No B or E string the part never plays is raised with them
    const up = result.steps[0].levers.flatMap((lever, string) => (lever ? [string] : []))
    expect(up).toEqual([9, 13, 16, 27])
  })

  it('warns when a note sounds almost until its lever has to be flipped', () => {
    // A flat for a whole bar and more, and A natural on the same string half a second after it stops
    const result = analyseLeverPart(part([[0, 7, 'Ab4'], [8, 1, 'A4']]), Eb)
    expect(result.flips[0]).toMatchObject({ verdict: 'fine', ringing: false, cutShort: true, held: 'A♭4' })
    expect(result.flips[0].silence).toBeCloseTo(0.5)
    expect(result.issues.map(issue => issue.kind)).toEqual(['cut-short'])
    expect(result.issues[0].places[0].where).toBe('bar 3 (A♭4 stops only 0.5 s before the flip, A4 to A♮)')
    // Stopped a second before, there is nothing to say
    expect(analyseLeverPart(part([[0, 6, 'Ab4'], [8, 1, 'A4']]), Eb).issues).toEqual([])
  })

  it('offers the neighbouring string for a repeated note only if that string is free', () => {
    // Quick E flats: the D string raised could share them, unless D natural is wanted there meanwhile
    const free = analyseLeverPart(part(scale(['Eb4', 'Eb4', 'Eb4', 'Eb4', 'Eb4', 'Eb4'], 0.25)), Eb)
    expect(free.issues.find(issue => issue.kind === 'repeated')!.places[0].where).toBe('bar 1 (E♭ with D♯)')
    const taken = analyseLeverPart(part(scale(['Eb4', 'Eb4', 'Eb4', 'D4', 'Eb4', 'Eb4', 'Eb4'], 0.25)), Eb)
    const repeated = taken.issues.find(issue => issue.kind === 'repeated')!
    expect(repeated.message).toContain('No second string')
    expect(repeated.places[0].where).toBe('bar 1 (E♭)')
  })

  it('goes into a long part with many impossible flips quickly', () => {
    // 2,400 notes: four bars in E flat, then a bar where E natural and E flat alternate too fast, and so on
    const events: Array<[number, number, string]> = []
    const plain = ['Eb4', 'F4', 'G4', 'Ab4', 'Bb4', 'C5', 'D5', 'Eb5']
    const awkward = ['E4', 'Eb4', 'E4', 'Eb4', 'F#4', 'F4', 'F#4', 'F4']
    for (let i = 0; i < 2400; i++) events.push([i * 0.5, 0.5, (Math.floor(i / 8) % 5 === 4 ? awkward : plain)[i % 8]])
    const started = performance.now()
    const result = analyseLeverPart(part(events), Eb)
    const took = performance.now() - started
    expect(result.noteCount).toBe(2400)
    expect(result.flips.filter(flip => flip.verdict === 'too-fast').length).toBeGreaterThan(100)
    // Some tens of milliseconds on its own; the allowance is for a machine busy with the other tests
    expect(took).toBeLessThan(1000)
  })
})
