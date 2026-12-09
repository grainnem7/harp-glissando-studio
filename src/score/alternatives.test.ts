// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { parseMusicXml } from './musicxml'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { leverAlternatives, leverWay, pedalAlternatives, pedalWay } from './alternatives'
import { leverChangeText } from './exportMusicXml'
import { LEVER_TUNINGS } from '../theory/levers'
import { LETTERS, noteName } from '../theory/harp'

/** A note ("F#4", "Bb3") or a rest ("r") of so many quarter notes, four divisions to the quarter. */
const n = (name: string, quarters: number) => {
  const m = name.match(/^([A-G])(#|b)?(\d)$/)
  const pitch = m ? `<pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch>` : '<rest/>'
  return `<note>${pitch}<duration>${quarters * 4}</duration></note>`
}

/** A harp part of the given bars, in four-four at sixty crotchets a minute. */
const score = (bars: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">${bars.map((bar, index) => `
    <measure number="${index + 1}">${index === 0 ? '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><direction-type><words>Andante</words></direction-type><sound tempo="60"/></direction>' : ''}${bar}</measure>`).join('')}
  </part>
</score-partwise>`

const partOf = (bars: string[]) => parseMusicXml(score(bars)).parts[0]
const changesOf = (analysis: ReturnType<typeof analysePart>) => analysis.changes.map(change => noteName(change.letter, change.to, true))

describe('a string chosen by hand', () => {
  // G and A natural in bar 1, a bar of rest, then G sharp
  const part = partOf([n('G4', 2) + n('A4', 2), n('r', 4), n('G#4', 4)])

  it('is left to the planner unless it is chosen: G sharp on the G string', () => {
    const planned = analysePart(part)
    expect(changesOf(planned)).toEqual(['G♯'])
    expect(LETTERS[planned.strings[2]! % 7]).toBe('G')
  })

  it('is honoured when it is chosen, and the pedalling planned round it: the note on the A string, as A flat', () => {
    const planned = analysePart(part, { pins: [{ from: 8, to: 12, pitchClass: 8, letter: 'A' }] })
    expect(changesOf(planned)).toEqual(['A♭'])
    expect(LETTERS[planned.strings[2]! % 7]).toBe('A')
    // And it is reported as a note played on the neighbouring string, as any other is
    expect(planned.respellings.map(respelling => respelling.letter)).toEqual(['A'])
  })

  it('holds only for the stretch it is given for', () => {
    // The same choice, but for a stretch the G sharp is not in
    const planned = analysePart(part, { pins: [{ from: 0, to: 4, pitchClass: 8, letter: 'A' }] })
    expect(changesOf(planned)).toEqual(['G♯'])
  })

  it('is let go where no setting could honour it with the notes around it', () => {
    // G sharp and A natural struck together: the A string is taken, so the G sharp cannot go to it
    const chord = score([n('G4', 4), n('r', 4), n('G#4', 4) + n('A4', 4).replace('<pitch>', '<chord/><pitch>')])
    const both = parseMusicXml(chord).parts[0]
    expect(changesOf(analysePart(both, { pins: [{ from: 8, to: 12, pitchClass: 8, letter: 'A' }] }))).toEqual(['G♯'])
  })

  it('is planned round from the start where that is cheapest', () => {
    // G sharp, then A natural: with the G sharp on the A string, the harp begins with A flat and moves A to natural after it
    const after = partOf([n('G4', 4), n('r', 4), n('G#4', 2) + n('A4', 2)])
    const planned = analysePart(after, { pins: [{ from: 8, to: 10, pitchClass: 8, letter: 'A' }] })
    expect(planned.steps[0].setting.A).toBe('flat')
    expect(changesOf(planned)).toEqual(['A♮'])
    expect(LETTERS[planned.strings[1]! % 7]).toBe('A')
  })
})

describe('other ways of pedalling a passage', () => {
  it('says what the feet do as the plan stands', () => {
    const part = partOf([n('G4', 2) + n('A4', 2), n('r', 4), n('G#4', 4)])
    const way = pedalWay(analysePart(part), 1)
    expect(way.changes).toEqual([{ letter: 'G', to: 'sharp', foot: 'right', name: 'G♯' }])
    expect(way.time).toBe('')
    expect(way.total).toEqual({ changes: 1, noTime: 0, hurried: 0 })
  })

  it('offers the note on its other string, with the pedal that moves instead and what the whole part then costs', () => {
    const part = partOf([n('G4', 2) + n('A4', 2), n('r', 4), n('G#4', 4)])
    const analysis = analysePart(part)
    const ways = pedalAlternatives(part, analysis, 1)
    expect(ways).toHaveLength(1)
    expect(ways[0].taken).toEqual(['G♯ as A♭'])
    expect(ways[0].changes.map(change => change.name)).toEqual(['A♭'])
    expect(ways[0].changes[0].foot).toBe('right')
    expect(ways[0].total.changes).toBe(1)
    expect(ways[0].pins).toEqual([{ from: 8, to: Infinity, pitchClass: 8, letter: 'A' }])
    // Taking it gives the plan it showed
    expect(changesOf(analysePart(part, { pins: ways[0].pins }))).toEqual(['A♭'])
  })

  it('offers none where the other string is taken by a note that has no other', () => {
    // F sharp with G natural in the passage: G flat would want the G string, and G natural has no other string
    const part = partOf([n('F4', 2) + n('G4', 2), n('r', 4), n('F#4', 2) + n('G4', 2)])
    const analysis = analysePart(part)
    expect(changesOf(analysis)).toEqual(['F♯'])
    expect(pedalAlternatives(part, analysis, 1)).toEqual([])
  })

  it('moves a second note where that makes room for the first', () => {
    // E flat and F sharp, then E and F natural struck together. E as F flat wants the F string, which is playing F:
    // so F goes to the E string as E sharp, and the two notes change places.
    const part = partOf([n('Eb4', 2) + n('F#4', 2), n('r', 4), n('E4', 4) + n('F4', 4).replace('<pitch>', '<chord/><pitch>')])
    const analysis = analysePart(part)
    expect(changesOf(analysis).sort()).toEqual(['E♮', 'F♮'])
    const ways = pedalAlternatives(part, analysis, 1)
    expect(ways).toHaveLength(1)
    expect([...ways[0].taken].sort()).toEqual(['E as F♭', 'F as E♯'])
    expect(ways[0].changes.map(change => change.name).sort()).toEqual(['E♯', 'F♭'])
  })

  it('has nothing to offer for the opening setting, or beyond the last change', () => {
    const part = partOf([n('G4', 2) + n('A4', 2), n('r', 4), n('G#4', 4)])
    const analysis = analysePart(part)
    expect(pedalAlternatives(part, analysis, 0)).toEqual([])
    expect(pedalAlternatives(part, analysis, 5)).toEqual([])
  })
})

describe('other ways of setting the levers for a passage', () => {
  const Eb = LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open
  const flipsOf = (analysis: ReturnType<typeof analyseLeverPart>) => analysis.flips.map(flip => leverChangeText(flip.name))
  // On a harp tuned in E flat: G and A natural, a bar of rest, then A flat
  const part = partOf([n('G4', 2) + n('A4', 2), n('r', 4), n('Ab4', 4)])

  it('takes the note on the string of its written name unless another is chosen', () => {
    expect(flipsOf(analyseLeverPart(part, Eb))).toEqual(['A♭4'])
  })

  it('honours a string chosen by hand: A flat on the G string, with its lever up', () => {
    const planned = analyseLeverPart(part, Eb, { pins: [{ from: 8, to: 12, pitchClass: 8, letter: 'G' }] })
    expect(flipsOf(planned)).toEqual(['G♯4'])
    expect(LETTERS[planned.strings[2]! % 7]).toBe('G')
  })

  it('offers the neighbouring string where the tuning lets it sound the note', () => {
    const analysis = analyseLeverPart(part, Eb)
    expect(leverWay(analysis, 1)).toMatchObject({ changes: [{ name: 'A♭4' }], time: '', total: { changes: 1, noTime: 0, hurried: 0 } })
    const ways = leverAlternatives(part, Eb, analysis, 1)
    expect(ways).toHaveLength(1)
    expect(ways[0].taken).toEqual(['A♭ as G♯'])
    expect(ways[0].changes).toEqual([{ name: 'G♯4' }])
    expect(flipsOf(analyseLeverPart(part, Eb, { pins: ways[0].pins }))).toEqual(['G♯4'])
  })

  it('offers none where no other string can sound the note: a lever only raises', () => {
    // F sharp could only be G flat, and the G string is tuned to G
    const sharp = partOf([n('F4', 2) + n('G4', 2), n('r', 4), n('F#4', 4)])
    const analysis = analyseLeverPart(sharp, Eb)
    expect(flipsOf(analysis)).toEqual(['F♯4'])
    expect(leverAlternatives(sharp, Eb, analysis, 1)).toEqual([])
  })
})
