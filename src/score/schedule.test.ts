// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { schedule } from './schedule'
import { analysePart } from './analyse'
import { parseMusicXml } from './musicxml'
import { parseMidi } from './midi'
import { markedMusicXml } from './exportMusicXml'

describe('what one foot can get through', () => {
  // A quarter of a second for a change once its string is free; half a second from one pedal to the next
  const late = (jobs: Array<[release: number, deadline: number, key: number]>) =>
    schedule(jobs.map(([release, deadline, key]) => ({ release, deadline, key })), 0.25, 0.5).late

  it('moves a pedal that has long been free before one that is free only at the last moment', () => {
    // Both wanted at 3 s: one free since the start, the other only from 2.4 s
    expect(late([[2.4, 3, 3], [0, 3, 5]])).toEqual([false, false])
    // Taken in the order given they would not both fit; nor do they if neither is free in time
    expect(late([[2.6, 3, 3], [2.6, 3, 5]])).toEqual([false, true])
  })

  it('does not charge the journey between pedals to a second move of the same pedal', () => {
    expect(late([[0, 0.3, 5], [0.3, 0.6, 5], [0.6, 0.9, 5]])).toEqual([false, false, false])
    // To a different pedal the foot needs half a second: one of the two is not made in time
    expect(late([[0, 0.3, 5], [0.3, 0.6, 4]]).filter(Boolean)).toHaveLength(1)
  })

  it('counts a change with no time for it as late whatever the order', () => {
    expect(late([[0, 0.1, 2], [0, 2, 3]])).toEqual([true, false])
  })

  it('does not get back, from a change it cannot make, the time it has spent on another', () => {
    // Two pedals free at 5.2 s and wanted at 5.5 and 5.6: half a second apart, the foot manages one.
    // A third change with no time at all, wanted at 5 s, is late in any order: taking it between
    // the other two must not put the clock back to 5 s and let the second through
    expect(late([[5.2, 5.5, 3], [4.9, 5, 2], [5.2, 5.6, 4]]).filter(Boolean)).toHaveLength(2)
  })

  it('fits each change into a rest of its own, where the hand has notes to play as well', () => {
    // A second for a lever. Two levers free from the start and wanted at 6 s; the hand rests from 3 s to 4 s only
    const jobs = [{ release: 0, deadline: 6, key: 1 }, { release: 0.5, deadline: 6, key: 2 }]
    expect(schedule(jobs, 1, 1, -Infinity, [[3, 4]]).late).toEqual([false, true])
    // A second rest takes the second lever; a rest too short for a lever takes none
    expect(schedule(jobs, 1, 1, -Infinity, [[1, 1.5], [3, 4], [4.5, 5.5]]).late).toEqual([false, false])
    expect(schedule(jobs, 1, 1, -Infinity, [[1, 1.5], [3, 3.9]]).late).toEqual([true, true])
    // With no rests given, the hand is free throughout; and the order the changes are taken in is told
    const free = schedule(jobs, 1, 1)
    expect(free.late).toEqual([false, false])
    expect(free.order).toEqual([0, 1])
    expect(free.done).toEqual([1, 2])
  })
})

const wrap = (measures: string) => `<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">${measures}</part>
</score-partwise>`
const first = (tempo: number) =>
  `<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><sound tempo="${tempo}"/>`
const note = (name: string, quarters: number, chord = false) => {
  const [, step, sign, octave] = name.match(/^([A-G])(#|b)?(\d)$/)!
  const alter = sign === '#' ? '<alter>1</alter>' : sign === 'b' ? '<alter>-1</alter>' : ''
  return `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step>${alter}<octave>${octave}</octave></pitch><duration>${quarters * 4}</duration></note>`
}
const rest = (quarters: number) => `<note><rest/><duration>${quarters * 4}</duration></note>`
const impossible = (xml: string) =>
  analysePart(parseMusicXml(xml).parts[0]).changes.filter(change => change.verdict === 'too-fast' || change.crowded).length

describe('passages testers found wrongly called impossible', () => {
  it('lets the right foot move A long before it moves F', () => {
    // A, two beats rest, F; then E F sharp G A flat together: A flat can be set during the rest
    expect(impossible(wrap(`
      <measure number="1">${first(100)}${note('A4', 1)}${rest(2)}${note('F4', 1)}</measure>
      <measure number="2">${note('E4', 4)}${note('F#4', 4, true)}${note('G4', 4, true)}${note('Ab4', 4, true)}</measure>`))).toBe(0)
  })

  it('finds a respelling more than a second before the change it frees', () => {
    // D sharp and C sharp, a low D, then C B B flat A in semiquavers: played E flat, C sharp, D, B sharp, C flat, B flat, A
    expect(impossible(wrap(`
      <measure number="1">${first(100)}${rest(1)}${note('D#4', 0.25)}${note('C#4', 0.25)}${rest(0.5)}${note('D2', 0.5)}${note('C4', 0.25)}${note('B3', 0.25)}${note('Bb3', 0.25)}${note('A3', 0.25)}${rest(0.5)}</measure>`))).toBe(0)
  })

  it('plays a chromatic cell on five neighbouring strings', () => {
    // G, a rest, then D D sharp E F F sharp in semiquavers: D, E flat, F flat, E sharp, G flat
    expect(impossible(wrap(`
      <measure number="1">${first(100)}${note('G3', 1)}${rest(1)}${note('D4', 0.25)}${note('D#4', 0.25)}${note('E4', 0.25)}${note('F4', 0.25)}${note('F#4', 0.25)}${rest(0.75)}</measure>`))).toBe(0)
  })
})

describe('the marked part at a rehearsal mark', () => {
  it('prints the pedals as they stand at the mark, and a change that comes after it under its own note', () => {
    // F in bar 1, F sharp on the second beat of bar 3, a rehearsal mark at bar 3
    const xml = wrap(`
      <measure number="1">${first(120)}${note('F4', 1)}${note('G4', 3)}</measure>
      <measure number="2">${note('G4', 4)}</measure>
      <measure number="3"><direction><direction-type><rehearsal>A</rehearsal></direction-type></direction>${note('G4', 1)}${note('F#4', 3)}</measure>`)
    const part = parseMusicXml(xml).parts[0]
    const marked = markedMusicXml(xml, part, analysePart(part), { settingAs: 'letters' })
    const atMark = marked.slice(marked.indexOf('<measure number="3">'))
    // The letters at A have F natural, which holds until the F sharp; the change is written at that note, after the setting
    expect(atMark).toContain('E♮ F♮ G♮ A♮')
    expect(atMark.indexOf('F♯</words>')).toBeGreaterThan(atMark.indexOf('E♮ F♮ G♮ A♮'))
    expect(marked.slice(0, marked.indexOf('<measure number="3">'))).not.toContain('F♯</words>')
  })
})

describe('reading a MIDI file with a system-exclusive message in it', () => {
  it('keeps the timing of what follows', () => {
    const tempo = [0x00, 0xff, 0x51, 0x03, 0x0f, 0x42, 0x40] // 60 to the minute
    // "General MIDI on", as very many exported files begin
    const sysex = [0x00, 0xf0, 0x05, 0x7e, 0x7f, 0x09, 0x01, 0xf7]
    const notes = [0x00, 0x90, 60, 80, 0x83, 0x60, 0x80, 60, 0, 0x00, 0xff, 0x2f, 0x00] // one crotchet at 480 to the beat
    const track = (body: number[]) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, body.length, ...body]
    const file = (body: number[]) => new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, ...track(body)]).buffer
    const plain = parseMidi(file([...tempo, ...notes])).parts[0]
    const withSysex = parseMidi(file([...sysex, ...tempo, ...notes])).parts[0]
    expect(withSysex.notes.map(n => [n.start, n.duration])).toEqual([[0, 1]])
    expect(withSysex.tempos).toEqual(plain.tempos)
    expect(withSysex.bars).toEqual(plain.bars)
  })
})
