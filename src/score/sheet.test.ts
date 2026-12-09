// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { parseMusicXml } from './musicxml'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { markedLeverPart, markedPart } from './exportMusicXml'
import { leverSheet, pedallingSheet } from './sheet'
import { LEVER_TUNINGS } from '../theory/levers'

const Eb = LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open

/** A note ("F#4", "Bb3") or a rest ("r") of so many quarter notes, four divisions to the quarter. */
const n = (name: string, quarters: number) => {
  const m = name.match(/^([A-G])(#|b)?(\d)$/)
  const pitch = m ? `<pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch>` : '<rest/>'
  return `<note>${pitch}<duration>${quarters * 4}</duration></note>`
}

/** A harp part of the given bars, in four-four at so many crotchets a minute. */
const score = (bars: string[], tempo = 60) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">${bars.map((bar, index) => `
    <measure number="${index + 1}">${index === 0 ? `<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><direction-type><words>Andante</words></direction-type><sound tempo="${tempo}"/></direction>` : ''}${bar}</measure>`).join('')}
  </part>
</score-partwise>`

const texts = (xml: string) => Array.from(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('words')).map(el => el.textContent)

describe('the sheet of suggested pedalling', () => {
  it('lists each pedal change with its bar, beat and foot, and says nothing of time where there is plenty', () => {
    // F and B in bar 1, a bar of rest, F sharp in bar 3; then B flat on the third beat of bar 4
    const xml = score([n('F4', 1) + n('B4', 3), n('r', 4), n('F#4', 1) + n('G4', 3), n('G4', 2) + n('Bb4', 2)])
    const part = parseMusicXml(xml).parts[0]
    expect(pedallingSheet(part, analysePart(part))).toEqual([
      { bar: '3', beat: 1, foot: 'right', change: 'F♯', time: '' },
      { bar: '4', beat: 3, foot: 'left', change: 'B♭', time: '' }
    ])
  })

  it('says in a word where a change is hurried, and where there is no time for it', () => {
    // F then F sharp half a second later, kept as written: possible, but hurried
    const hurried = score([n('F4', 0.5) + n('F#4', 0.5) + n('G4', 3)])
    const first = parseMusicXml(hurried).parts[0]
    expect(pedallingSheet(first, analysePart(first, { keepSpelling: true }))[0]).toMatchObject({ bar: '1', foot: 'right', change: 'F♯', time: 'hurried' })
    // The same a sixteenth of a second apart: no foot is that quick
    const none = score([n('F4', 0.25) + n('F#4', 0.25) + n('G4', 3.5)], 240)
    const second = parseMusicXml(none).parts[0]
    expect(pedallingSheet(second, analysePart(second, { keepSpelling: true }))[0]).toMatchObject({ change: 'F♯', time: 'no time' })
  })

  it('has nothing to list for a part that needs no change', () => {
    const xml = score([n('C4', 1) + n('D4', 1) + n('E4', 2)])
    const part = parseMusicXml(xml).parts[0]
    expect(pedallingSheet(part, analysePart(part))).toEqual([])
  })
})

describe('the sheet of suggested lever changes', () => {
  it('lists each lever where the hand can move it, by string and octave, with no foot', () => {
    const xml = score([n('F4', 1) + n('G4', 3), n('r', 4), n('F#4', 1) + n('G4', 3)])
    const part = parseMusicXml(xml).parts[0]
    expect(leverSheet(part, analyseLeverPart(part, Eb))).toEqual([{ bar: '2', beat: 1, change: 'F♯4', time: '' }])
  })
})

describe('a marked part without the changes', () => {
  const xml = score([n('F4', 1) + n('G4', 3), n('r', 4), n('F#4', 1) + n('G4', 3)])
  const part = parseMusicXml(xml).parts[0]

  it('keeps the opening pedal setting and leaves the pedal changes out', () => {
    const analysis = analysePart(part)
    const withThem = markedPart(xml, part, analysis, { settingAs: 'letters' })
    const without = markedPart(xml, part, analysis, { settingAs: 'letters', changes: false })
    expect(withThem.markings.map(marking => marking.kind)).toEqual(['setting', 'change'])
    expect(without.markings.map(marking => marking.kind)).toEqual(['setting'])
    expect(texts(without.xml)).not.toContain('F♯')
    // The changes are on the sheet instead
    expect(pedallingSheet(part, analysis).map(row => row.change)).toEqual(['F♯'])
  })

  it('keeps the lever harp\'s tuning and opening levers and leaves the lever changes out', () => {
    const analysis = analyseLeverPart(part, Eb)
    const withThem = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major')
    const without = markedLeverPart(xml, part, analysis, 'Lever harp tuned in E♭ major', { changes: false })
    expect(withThem.markings.map(marking => marking.kind)).toEqual(['heading', 'change'])
    expect(without.markings.map(marking => marking.kind)).toEqual(['heading'])
    expect(texts(without.xml)).toContain('Lever harp tuned in E♭ major')
    expect(texts(without.xml)).not.toContain('F♯4')
  })
})
