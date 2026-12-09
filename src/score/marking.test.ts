// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { parseMusicXml } from './musicxml'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { WrittenMarking, markedLeverPart, markedMusicXml, markedPart } from './exportMusicXml'
import { LEVER_TUNINGS } from '../theory/levers'

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const Eb = LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open

/** A note ("F#4", "Bb3") or a rest ("r") of so many quarter notes, four divisions to the quarter. `more` goes inside it. */
const n = (name: string, quarters: number, more = '') => {
  const chord = more.includes('<chord/>') ? '<chord/>' : ''
  const grace = more.includes('<grace/>') ? '<grace/>' : ''
  const rest = more.replace('<chord/>', '').replace('<grace/>', '')
  const m = name.match(/^([A-G])(#|b)?(\d)$/)
  const pitch = m ? `<pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch>` : '<rest/>'
  return `<note>${grace}${chord}${pitch}${grace ? '' : `<duration>${quarters * 4}</duration>`}${rest}</note>`
}
const upper = '<staff>1</staff>'
const lower = '<staff>2</staff>'
const back = (quarters: number) => `<backup><duration>${quarters * 4}</duration></backup>`

/** A harp part of the given bars, in four-four at so many crotchets a minute. */
const score = (bars: string[], tempo = 60) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">${bars.map((bar, index) => `
    <measure number="${index + 1}">${index === 0 ? `<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><direction-type><words>Andante</words></direction-type><sound tempo="${tempo}"/></direction>` : ''}${bar}</measure>`).join('')}
  </part>
</score-partwise>`

const midiOf = (note: Element): number | null => {
  const pitch = note.getElementsByTagName('pitch')[0]
  if (!pitch) return null
  const text = (name: string) => pitch.getElementsByTagName(name)[0]?.textContent ?? ''
  return 12 * (Number(text('octave')) + 1) + SEMITONE[text('step')] + Number(text('alter') || 0)
}

/**
 * Every marking found in a marked file that carries the app's name: what it
 * says, and the note or rest it stands before (which bar, which <note> of the
 * bar counting from 1, and whether that is a rest).
 */
function written(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return Array.from(doc.getElementsByTagName('direction'))
    .filter(el => (el.getAttribute('id') ?? '').startsWith('harp-lab-'))
    .map(el => {
      let next = el.nextElementSibling
      while (next && next.tagName !== 'note') next = next.nextElementSibling
      const bar = el.parentElement!
      const notes = Array.from(bar.children).filter(child => child.tagName === 'note')
      return {
        id: el.getAttribute('id')!,
        text: el.getElementsByTagName('words')[0]?.textContent ?? (el.getElementsByTagName('harp-pedals').length > 0 ? 'diagram' : ''),
        bar: bar.getAttribute('number'),
        note: next ? notes.indexOf(next) + 1 : 0,
        rest: next ? next.getElementsByTagName('rest').length > 0 : false,
        chord: next ? next.getElementsByTagName('chord').length > 0 : false,
        placement: el.getAttribute('placement')
      }
    })
}
const find = (xml: string, text: string) => written(xml).find(marking => marking.text === text)!

describe('where a pedal change is written in the marked part', () => {
  it('stands under the note it is for, however long the pedal was free before', () => {
    // F in bar 1, a bar of rest, F sharp in bar 3: harpists want the pedal under the note that needs it
    const xml = score([n('F4', 1) + n('G4', 3), n('r', 4), n('F#4', 1) + n('G4', 3)])
    const part = parseMusicXml(xml).parts[0]
    const marked = markedMusicXml(xml, part, analysePart(part), { settingAs: 'letters' })
    expect(find(marked, 'F♯')).toMatchObject({ bar: '3', note: 1, rest: false })
  })

  it('never stands under a note that still wants the pedal where it was', () => {
    // D flat, then D natural a quaver later: the D natural is written under the D natural, not under the D flat
    const xml = score([n('C4', 1) + n('Db4', 0.5) + n('D4', 0.5) + n('E4', 2)])
    const part = parseMusicXml(xml).parts[0]
    const marked = markedMusicXml(xml, part, analysePart(part, { keepSpelling: true }), { settingAs: 'letters' })
    expect(find(marked, 'D♮')).toMatchObject({ bar: '1', note: 3 })
  })

  it('writes the pedals wanted by one note as one marking, right foot above left', () => {
    // F and B in bar 1; F sharp and B flat together at the head of bar 2
    const xml = score([n('F4', 1) + n('G4', 1) + n('B4', 1) + n('G4', 1), n('F#4', 2) + n('Bb4', 2, '<chord/>') + n('G4', 2)])
    const part = parseMusicXml(xml).parts[0]
    const analysis = analysePart(part)
    expect(analysis.steps.map(step => step.label)).toEqual(['Start', 'Bar 2'])
    const { xml: marked, markings } = markedPart(xml, part, analysis, { settingAs: 'letters' })
    expect(find(marked, 'F♯\nB♭')).toMatchObject({ bar: '2', note: 1, chord: false })
    expect(written(marked)).toHaveLength(2)
    // It is one marking, and says how the pedals stand once it is made
    expect(markings.map(marking => [marking.kind, marking.text, marking.at, marking.changed])).toEqual([
      ['setting', 'E♮ F♮ G♮ A♮\nD♮ C♮ B♮', 0, []],
      ['change', 'F♯\nB♭', 4, ['B', 'F']]
    ])
    expect(markings[1].setting).toMatchObject({ F: 'sharp', B: 'flat' })
  })

  it('prints at a rehearsal mark the pedals as they stand there, and the changes to come under their own notes', () => {
    // F sharp is needed on the second beat of bar 3, where A stands, and B flat on the fourth
    const xml = score([
      n('F4', 1) + n('G4', 3),
      n('G4', 4),
      '<direction><direction-type><rehearsal>A</rehearsal></direction-type></direction>' + n('B4', 1) + n('F#4', 1) + n('G4', 1) + n('Bb4', 1)
    ])
    const part = parseMusicXml(xml).parts[0]
    const analysis = analysePart(part)
    expect(analysis.steps.map(step => step.label)).toEqual(['Start', 'Bar 3, beat 2', 'Bar 3, beat 4'])
    const { xml: marked, markings } = markedPart(xml, part, analysis, { settingAs: 'letters' })
    // The same letters as at the opening, printed again at A
    expect(written(marked).filter(marking => marking.text === 'E♮ F♮ G♮ A♮\nD♮ C♮ B♮').map(marking => [marking.bar, marking.note])).toEqual([['1', 1], ['3', 1]])
    expect(find(marked, 'F♯')).toMatchObject({ bar: '3', note: 2 })
    expect(find(marked, 'B♭')).toMatchObject({ bar: '3', note: 4 })
    expect(markings.map(marking => `${marking.kind} at ${marking.at}`)).toEqual(['setting at 0', 'setting at 8', 'change at 9', 'change at 11'])
    expect(markings[1].setting).toMatchObject({ F: 'natural', B: 'natural' })
    expect(markings[2].setting).toMatchObject({ F: 'sharp', B: 'natural' })
    expect(markings[3].setting).toMatchObject({ F: 'sharp', B: 'flat' })
  })

  it('goes between the staves unless asked otherwise, and under a single staff', () => {
    const upperStaff = n('F4', 1, upper) + n('G4', 3, upper)
    const two = score([upperStaff + back(4) + n('C3', 4, lower), n('F#4', 4, upper) + back(4) + n('C3', 4, lower)])
    const part = parseMusicXml(two).parts[0]
    const staffOf = (file: string) => file.match(/<direction placement="(\w+)"[^>]*><direction-type><words>F♯<\/words><\/direction-type>(<staff>\d<\/staff>)?/)!.slice(1)
    // Between the staves is below the upper one
    expect(staffOf(markedMusicXml(two, part, analysePart(part)))).toEqual(['below', '<staff>1</staff>'])
    expect(staffOf(markedMusicXml(two, part, analysePart(part), { placement: 'below' }))).toEqual(['below', '<staff>2</staff>'])
    expect(staffOf(markedMusicXml(two, part, analysePart(part), { placement: 'above' }))).toEqual(['above', '<staff>1</staff>'])
    const one = score([n('F4', 1) + n('G4', 3), n('F#4', 4)])
    expect(staffOf(markedMusicXml(one, parseMusicXml(one).parts[0], analysePart(parseMusicXml(one).parts[0])))).toEqual(['below', undefined])
  })

  it('never comes between the notes of a chord, and leaves the music as it was', () => {
    // Two staves, chords, a second voice reached by going back, and a grace note
    const xml = score([
      n('F4', 1, upper) + n('A4', 1, '<chord/>' + upper) + n('G4', 1, upper) + n('B4', 1, '<chord/>' + upper) + n('r', 2, upper) +
        back(4) + n('C3', 2, lower) + n('E3', 2, '<chord/>' + lower) + n('r', 2, lower),
      n('G4', 0, '<grace/>' + upper) + n('F#4', 2, upper) + n('Bb4', 2, '<chord/>' + upper) + n('G4', 2, upper) +
        back(4) + n('C3', 4, lower) + n('Eb3', 4, '<chord/>' + lower)
    ])
    const part = parseMusicXml(xml).parts[0]
    const marked = markedMusicXml(xml, part, analysePart(part))
    const found = written(marked)
    // The setting as a diagram and in letters, and the pedals for bar 2
    expect(found.map(marking => marking.text)).toHaveLength(3)
    expect(found.some(marking => marking.chord)).toBe(false)
    const again = parseMusicXml(marked).parts[0]
    expect(again.notes.map(note => [note.start, note.duration, note.midi, note.staff])).toEqual(part.notes.map(note => [note.start, note.duration, note.midi, note.staff]))
    expect(again.bars.map(bar => [bar.start, bar.length])).toEqual(part.bars.map(bar => [bar.start, bar.length]))
    // The pitches are in the file in the order they were
    const pitches = (file: string) => Array.from(new DOMParser().parseFromString(file, 'application/xml').getElementsByTagName('note')).map(midiOf)
    expect(pitches(marked)).toEqual(pitches(xml))
  })
})

describe('where a lever change is written in the marked part', () => {
  it('goes before the rest in which it can be made, not on the note that needs it', () => {
    const xml = score([n('F4', 1) + n('G4', 3), n('r', 4), n('F#4', 1) + n('G4', 3)])
    const part = parseMusicXml(xml).parts[0]
    const { xml: marked } = markedLeverPart(xml, part, analyseLeverPart(part, Eb), 'Lever harp tuned in E♭ major')
    expect(find(marked, 'F♯4')).toMatchObject({ bar: '2', note: 1, rest: true })
  })

  it('writes each lever where it can be flipped, since one hand takes them one after another', () => {
    // F is last played on the first beat of bar 1 and A flat on the third; both levers are up for bar 2
    const xml = score([n('F4', 1) + n('G4', 1) + n('Ab4', 1) + n('G4', 1), n('F#4', 2) + n('A4', 2, '<chord/>') + n('G4', 2)])
    const part = parseMusicXml(xml).parts[0]
    const { xml: marked, markings } = markedLeverPart(xml, part, analyseLeverPart(part, Eb), 'Lever harp tuned in E♭ major')
    expect(find(marked, 'F♯4')).toMatchObject({ bar: '1', note: 2 })
    expect(find(marked, 'A♮4')).toMatchObject({ bar: '1', note: 4 })
    expect(markings.map(marking => [marking.kind, marking.text, marking.at, marking.flipped])).toEqual([
      ['heading', 'Lever harp tuned in E♭ major', 0, []],
      ['change', 'F♯4', 1, [17]],
      ['change', 'A♮4', 3, [19]]
    ])
    // Each says how the levers stand once it is made
    expect([markings[1].levers![17], markings[1].levers![19]]).toEqual([true, false])
    expect([markings[2].levers![17], markings[2].levers![19]]).toEqual([true, true])
  })

  it('writes every lever flipped in one long rest at that rest', () => {
    // Four levers for bar 3, with four seconds in which to flip them: a second each
    const xml = score([n('Eb3', 4) + n('Bb3', 4, '<chord/>') + n('Eb4', 4, '<chord/>') + n('Bb4', 4, '<chord/>'), n('r', 4), n('E3', 4) + n('B3', 4, '<chord/>') + n('E4', 4, '<chord/>') + n('B4', 4, '<chord/>')], 120)
    const part = parseMusicXml(xml).parts[0]
    const analysis = analyseLeverPart(part, Eb)
    expect(analysis.flips.map(flip => flip.flipAt)).toEqual([0, 2, 4, 6])
    const { xml: marked, markings } = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major')
    expect(find(marked, 'E♮3 B♮3 E♮4 B♮4')).toMatchObject({ bar: '2', note: 1, rest: true })
    expect(markings.map(marking => marking.kind)).toEqual(['heading', 'change'])
    expect(markings[1].flipped).toEqual([9, 13, 16, 20])
  })

  it('goes where the left hand has a rest for it, though the string was free sooner and the hand is busy later', () => {
    // The F string is free from the first beat. The lower staff rests for the second half of bar 1 only,
    // and plays quavers through bar 2 and on: the lever is flipped in that rest, two bars before it is needed
    const quavers = Array.from({ length: 8 }, () => n('C3', 0.5, lower)).join('')
    const xml = score([
      n('F4', 1, upper) + n('G4', 3, upper) + back(4) + n('C3', 1, lower) + n('C3', 1, lower) + n('r', 2, lower),
      n('G4', 4, upper) + back(4) + quavers,
      n('F#4', 1, upper) + n('G4', 3, upper) + back(4) + quavers
    ])
    const part = parseMusicXml(xml).parts[0]
    const analysis = analyseLeverPart(part, Eb)
    expect(analysis.flips).toHaveLength(1)
    expect(analysis.flips[0]).toMatchObject({ name: 'F4 to F♯', handBusy: false })
    // The hand is free once it has plucked the second crotchet of bar 1
    expect(analysis.flips[0].flipAt).toBeCloseTo(1)
    const { xml: marked } = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major')
    // Written at the rest of the lower staff: the fifth <note> of bar 1, after two of the upper staff and two of the lower
    expect(find(marked, 'F♯4')).toMatchObject({ bar: '1', note: 5, rest: true, placement: 'below' })
  })

  it('leaves a lever until the bar before it is needed, when the hand is free then', () => {
    // F in bar 1, F sharp in bar 5, nothing in the way: marked in bar 4, not in bar 1
    const xml = score([n('F4', 1) + n('G4', 3), n('G4', 4), n('G4', 4), n('G4', 2) + n('A4', 2), n('F#4', 4)])
    const part = parseMusicXml(xml).parts[0]
    const analysis = analyseLeverPart(part, Eb)
    expect(analysis.flips[0].flipAt).toBeCloseTo(12)
    const { xml: marked } = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major')
    expect(find(marked, 'F♯4')).toMatchObject({ bar: '4', note: 1 })
  })
})

describe('what the marked part says of itself', () => {
  // Two bars played twice: F sharp at the end of bar 2, and F natural again on going back
  const xml = score([
    n('F4', 1) + n('G4', 1) + n('A4', 1) + n('G4', 1),
    n('G4', 1) + n('A4', 1) + n('G4', 1) + n('F#4', 1) + '<barline location="right"><repeat direction="backward"/></barline>',
    n('G4', 4)
  ], 120)
  const part = parseMusicXml(xml).parts[0]
  // (With the notes kept on the strings they are written for: otherwise the F is played as E sharp on going back)
  const pedals = analysePart(part, { keepSpelling: true })

  const ids = (file: string) =>
    Array.from(new DOMParser().parseFromString(file, 'application/xml').getElementsByTagName('direction')).map(el => el.getAttribute('id'))
  const directionsOf = (markings: WrittenMarking[]) => [...new Set(markings.flatMap(marking => marking.directions))].sort()

  it('names every marking it writes, and none of the composer\'s', () => {
    const { xml: marked, markings } = markedPart(xml, part, pedals)
    // The composer's tempo marking comes first and has no name; then the diagram, the letters and the change
    expect(ids(marked)).toEqual([null, 'harp-lab-1', 'harp-lab-2', 'harp-lab-3'])
    expect(directionsOf(markings)).toEqual(['harp-lab-1', 'harp-lab-2', 'harp-lab-3'])
  })

  it('lists a pedal part\'s markings in the order they are met, with the pedals after each', () => {
    const { xml: marked, markings } = markedPart(xml, part, pedals)
    expect(markings.map(({ kind, text, when, at, directions, changed }) => ({ kind, text, when, at, directions, changed }))).toEqual([
      // The opening setting is written twice over, as a diagram and in letters
      { kind: 'setting', text: 'E♮ F♮ G♮ A♮\nD♮ C♮ B♮', when: undefined, at: 0, directions: ['harp-lab-1', 'harp-lab-2'], changed: [] },
      // F sharp is wanted both times through: written once, plainly, under the F sharp
      { kind: 'change', text: 'F♯', when: undefined, at: 7, directions: ['harp-lab-3'], changed: ['F'] },
      // F natural again only on going back: under the opening setting, in the same text
      { kind: 'change', text: 'F♮', when: '2nd time:', at: 8, directions: ['harp-lab-2'], changed: ['F'] }
    ])
    expect(markings[0].setting!.F).toBe('natural')
    expect(markings[1].setting!.F).toBe('sharp')
    expect(markings[2].setting!.F).toBe('natural')
    expect(find(marked, 'E♮ F♮ G♮ A♮\nD♮ C♮ B♮\n\n2nd time: F♮')).toMatchObject({ bar: '1', note: 1 })
  })

  it('lists a lever part\'s markings, with the levers after each', () => {
    const analysis = analyseLeverPart(part, Eb)
    const { xml: marked, markings } = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major\nLevers up: every A')
    expect(ids(marked)).toEqual([null, 'harp-lab-1', 'harp-lab-2', 'harp-lab-3'])
    expect(markings.map(({ kind, text, when, at, directions, flipped }) => ({ kind, text, when, at, directions, flipped }))).toEqual([
      { kind: 'heading', text: 'Lever harp tuned in E♭ major\nLevers up: every A', when: undefined, at: 0, directions: ['harp-lab-1'], flipped: [] },
      { kind: 'change', text: 'F♯4', when: undefined, at: 1, directions: ['harp-lab-3'], flipped: [17] },
      { kind: 'change', text: 'F♮4', when: '2nd time:', at: 8, directions: ['harp-lab-2'], flipped: [17] }
    ])
    // The heading gives the levers as they start; each change, as they stand once it is made
    expect(markings[0].levers).toEqual(analysis.steps[0].levers)
    expect(markings[0].levers![17]).toBe(false)
    expect(markings[1].levers![17]).toBe(true)
    expect(markings[2].levers![17]).toBe(false)
    expect(markings[1].levers!.filter((up, string) => up !== markings[0].levers![string])).toHaveLength(1)
  })

  it('gives fresh names when a marked copy is marked again', () => {
    const once = markedMusicXml(xml, part, pedals)
    const reread = parseMusicXml(once).parts[0]
    const twice = markedPart(once, reread, analysePart(reread))
    const named = ids(twice.xml).filter((id): id is string => id !== null)
    expect(new Set(named).size).toBe(named.length)
    expect(named.sort()).toEqual(directionsOf(twice.markings))
  })
})
