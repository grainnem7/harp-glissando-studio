// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { parseMusicXml, ScoreReadError } from './musicxml'
import { analysePart } from './analyse'
import { markedMusicXml } from './exportMusicXml'
import { describePosition, secondsAt } from './types'

const note = (step: string, octave: number, duration: number, extra = '', alter = 0) => `
  <note>${extra.includes('<chord/>') ? '<chord/>' : ''}
    <pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>
    <duration>${duration}</duration>${extra.replace('<chord/>', '')}
  </note>`

const SCORE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Test Piece</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Flute</part-name></score-part>
    <score-part id="P2"><part-name>Harp</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      ${note('G', 5, 8)}
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
      <direction><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="90"/></direction>
      ${note('C', 4, 2, '<staff>1</staff>')}
      ${note('E', 4, 2, '<chord/><staff>1</staff>')}
      ${note('G', 4, 2, '<chord/><staff>1</staff>')}
      ${note('F', 4, 2, '<staff>1</staff>', 1)}
      ${note('B', 4, 4, '<tie type="start"/><staff>1</staff>', -1)}
      <backup><duration>8</duration></backup>
      ${note('C', 2, 8, '<staff>2</staff>')}
    </measure>
    <measure number="2">
      ${note('B', 4, 4, '<tie type="stop"/><staff>1</staff>', -1)}
      <note><rest/><duration>4</duration><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><grace/><pitch><step>D</step><octave>3</octave></pitch><staff>2</staff></note>
      ${note('C', 3, 8, '<staff>2</staff>')}
    </measure>
  </part>
</score-partwise>`

describe('reading MusicXML', () => {
  const score = parseMusicXml(SCORE)
  const harp = score.parts[1]

  it('finds the parts and the title', () => {
    expect(score.title).toBe('Test Piece')
    expect(score.parts.map(p => p.name)).toEqual(['Flute', 'Harp'])
  })

  it('reads bars, tempo and rehearsal marks', () => {
    expect(harp.bars.map(b => [b.number, b.start, b.length])).toEqual([['1', 0, 4], ['2', 4, 4]])
    expect(harp.bars[0].rehearsal).toBe('A')
    expect(harp.tempos).toEqual([{ at: 0, bpm: 90 }])
    expect(harp.tempoAssumed).toBe(false)
    // Four quarters at 90 to the minute
    expect(secondsAt(harp, 4)).toBeCloseTo(4 * 60 / 90)
    expect(describePosition(harp, 5)).toBe('bar 2, beat 2')
  })

  it('reads notes with their spelling, staff and position', () => {
    const upper = harp.notes.filter(n => n.staff === 1)
    expect(upper.map(n => [n.start, n.duration, n.midi])).toEqual([
      [0, 1, 60], [0, 1, 64], [0, 1, 67], // the chord
      [1, 1, 66],                          // F♯
      [2, 4, 70]                           // B♭, tied into the next bar: one long note
    ])
    expect(upper[3]).toMatchObject({ letter: 'F', accidental: 'sharp' })
    expect(upper[4]).toMatchObject({ letter: 'B', accidental: 'flat' })
  })

  it('reads the lower staff after a backup, and grace notes', () => {
    const lower = harp.notes.filter(n => n.staff === 2)
    expect(lower.map(n => [n.start, n.duration, n.midi, Boolean(n.grace)])).toEqual([
      [0, 4, 36, false],
      [4, 0, 50, true],
      [4, 4, 48, false]
    ])
  })

  it('can be analysed straight away', () => {
    const result = analysePart(harp)
    expect(result.noteCount).toBe(8)
    expect(result.steps[0].setting).toMatchObject({ F: 'sharp', B: 'flat' })
    expect(result.changes).toEqual([])
  })

  it('explains files it cannot read', () => {
    expect(() => parseMusicXml('<html><body>hello</body></html>')).toThrow(ScoreReadError)
    expect(() => parseMusicXml('<score-timewise/>')).toThrow(/timewise/)
    expect(() => parseMusicXml('<score-partwise><part-list/></score-partwise>')).toThrow(/No notes/)
  })
})

describe('reading what real exports contain', () => {
  const wrap = (measures: string) => `<score-partwise version="4.0">
    <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
    <part id="P1">${measures}</part>
  </score-partwise>`
  const first = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'

  it('leaves out cue notes but keeps the numbering of the notes around them', () => {
    const part = parseMusicXml(wrap(`<measure number="1">${first}
      ${note('C', 4, 1)}
      <note><cue/><pitch><step>G</step><octave>5</octave></pitch><duration>2</duration></note>
      ${note('D', 4, 1)}
    </measure>`)).parts[0]
    expect(part.notes.map(n => [n.midi, n.start, n.source])).toEqual([[60, 0, [0]], [62, 3, [2]]])
  })

  it('reads a metronome mark that has no playback tempo beside it', () => {
    const mark = (unit: string, perMinute: string, dot = '') => parseMusicXml(wrap(`<measure number="1">${first}
      <direction><direction-type><metronome><beat-unit>${unit}</beat-unit>${dot}<per-minute>${perMinute}</per-minute></metronome></direction-type></direction>
      ${note('C', 4, 4)}
    </measure>`)).parts[0]
    expect(mark('quarter', '72').tempos).toEqual([{ at: 0, bpm: 72 }])
    expect(mark('half', '60').tempos).toEqual([{ at: 0, bpm: 120 }])
    expect(mark('quarter', 'c. 50', '<beat-unit-dot/>').tempos).toEqual([{ at: 0, bpm: 75 }])
    expect(mark('quarter', '72').tempoAssumed).toBe(false)
  })

  it('reads a glissando line, and says what the pedals would make it sound', () => {
    const gliss = (type: string) => `<notations><glissando line-type="wavy" type="${type}"/></notations>`
    const part = parseMusicXml(wrap(`<measure number="1">${first}
      ${note('B', 3, 1, '', -1)}${note('E', 4, 1, '', -1)}
      ${note('C', 3, 1, gliss('start'))}${note('C', 6, 1, gliss('stop'))}
    </measure>`)).parts[0]
    expect(part.notes.map(n => n.gliss)).toEqual([undefined, undefined, 'start', 'stop'])
    const issue = analysePart(part).issues.find(found => found.kind === 'glissando')!
    expect(issue.severity).toBe('note')
    expect(issue.places[0].where).toBe('bar 1, beat 3 (D♮ C♮ B♭ | E♭ F♮ G♮ A♮)')
  })

  it('writes the pedal setting at a glissando in the marked part, since it sounds every string', async () => {
    const { markedMusicXml } = await import('./exportMusicXml')
    const gliss = (type: string) => `<notations><glissando line-type="wavy" type="${type}"/></notations>`
    const xml = wrap(`<measure number="1">${first}
      ${note('B', 3, 1, '', -1)}${note('E', 4, 1, '', -1)}
      ${note('C', 3, 1, gliss('start'))}${note('C', 6, 1, gliss('stop'))}
    </measure>`)
    const part = parseMusicXml(xml).parts[0]
    const marked = markedMusicXml(xml, part, analysePart(part))
    // Once at the start, once at the glissando
    expect(marked.match(/<harp-pedals>/g)).toHaveLength(2)
    expect(markedMusicXml(xml, part, analysePart(part), { atGlissandi: false }).match(/<harp-pedals>/g)).toHaveLength(1)
  })

  it('joins a tie that is only drawn, not marked as sounding', () => {
    const tied = (type: string) => `<notations><tied type="${type}"/></notations>`
    const part = parseMusicXml(wrap(`<measure number="1">${first}
      ${note('C', 4, 2, tied('start'))}${note('C', 4, 2, tied('stop'))}
    </measure>`)).parts[0]
    expect(part.notes.map(n => [n.start, n.duration])).toEqual([[0, 4]])
  })
})

describe('writing the marked part back out', async () => {
  const { markedMusicXml, changeText } = await import('./exportMusicXml')
  const n = (step: string, octave: number, alter = 0) => `
    <note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>1</duration><type>quarter</type><staff>1</staff></note>`
  // C, C♯, C, E (the C♯ is better played as D♭), then a bar that needs F♯ after an F
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      ${n('C', 4)}${n('C', 4, 1)}${n('C', 4)}${n('F', 4)}
    </measure>
    <measure number="2">${n('E', 4)}${n('G', 4)}${n('A', 4)}${n('B', 4)}</measure>
    <measure number="3">
      <direction><direction-type><rehearsal>A</rehearsal></direction-type></direction>
      ${n('F', 4, 1)}${n('G', 4)}${n('A', 4)}${n('B', 4)}
    </measure>
  </part>
</score-partwise>`

  const part = parseMusicXml(xml).parts[0]
  const analysis = analysePart(part)
  const marked = markedMusicXml(xml, part, analysis)
  const again = parseMusicXml(marked).parts[0]

  it('respells notes onto the strings that play them, without changing their pitch', () => {
    expect(analysis.respellings.map(r => `${r.written}>${r.playAs}`)).toEqual(['C♯>D♭'])
    expect(again.notes.map(note => note.midi)).toEqual(part.notes.map(note => note.midi))
    expect(again.notes[1]).toMatchObject({ letter: 'D', accidental: 'flat' })
    expect(marked).toContain('<accidental>flat</accidental>')
    // Checked again, the corrected part needs no respelling
    expect(analysePart(again).respellings).toEqual([])
  })

  it('gives the opening setting as a pedal diagram, in pedal order', () => {
    const steps = [...marked.matchAll(/<pedal-step>([A-G])<\/pedal-step><pedal-alter>(-?\d)<\/pedal-alter>/g)].slice(0, 7)
    expect(steps.map(m => m[1]).join('')).toBe('DCBEFGA')
    expect(steps.map(m => m[2]).join(' ')).toBe('-1 0 0 0 0 0 0')
    expect(marked.indexOf('<harp-pedals>')).toBeLessThan(marked.indexOf('<note>'))
  })

  it('writes each change as the new position only, and repeats the setting at a rehearsal mark', () => {
    expect(analysis.steps.map(step => step.label)).toEqual(['Start', 'Bar 3'])
    expect(marked.match(/<harp-pedals>/g)).toHaveLength(2)
    // The change is written under the note it is for, the first of bar 3. The setting repeated at the
    // rehearsal mark stands on the same note, so the change goes under it in the same words
    expect(marked.slice(0, marked.indexOf('<measure number="3">'))).not.toContain('F♯</words>')
    expect(marked.slice(marked.indexOf('<measure number="3">'))).toMatch(/\n\nF♯<\/words>/)
  })

  it('writes simultaneous changes with the right foot above the left', () => {
    const step = {
      at: 0, label: '', setting: analysis.steps[0].setting,
      changes: [
        { letter: 'B', to: 'flat' }, { letter: 'E', to: 'flat' }, { letter: 'A', to: 'flat' }
      ].map(c => ({ ...analysis.changes[0], ...c })) as never
    }
    expect(changeText(step)).toBe('E♭ A♭\nB♭')
  })

  it('can leave the spelling and the changes alone', () => {
    const plain = markedMusicXml(xml, part, analysis, { respell: false, changes: false, atRehearsalMarks: false, settingAs: 'diagram' })
    expect(plain).not.toContain('<words>')
    expect(plain.match(/<harp-pedals>/g)).toHaveLength(1)
    expect(parseMusicXml(plain).parts[0].notes[1]).toMatchObject({ letter: 'C', accidental: 'sharp' })
  })
})

describe('markings that fall on one note', () => {
  const bar = (number: number, notes: string, first = false) => `
    <measure number="${number}">${first ? '<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="60"/></direction>' : ''}
      ${notes}
    </measure>`
  const file = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">
    ${bar(1, note('F', 4, 2) + note('B', 4, 2, '<chord/>') + note('C', 4, 2) + note('D', 4, 2) + note('E', 4, 2), true)}
    ${bar(2, note('F', 4, 2, '', 1) + note('B', 4, 2, '<chord/>', -1) + note('G', 4, 2) + note('G', 4, 4))}
  </part>
</score-partwise>`
  const harp = parseMusicXml(file).parts[0]
  const marked = markedMusicXml(file, harp, analysePart(harp), { settingAs: 'letters' })

  it('writes two pedal changes on one note as one marking, right foot above left', () => {
    // F sharp and B flat are wanted by the same chord, at the head of bar 2
    expect(marked).toContain('<words>F♯\nB♭</words>')
    expect(marked.match(/<direction /g)).toHaveLength(2)
  })

  it('keeps every marking under the staff it belongs to', () => {
    expect(marked.match(/<direction placement="below"/g)).toHaveLength(2)
  })
})

describe('a part that does not say which hand plays what', () => {
  const wrap = (measures: string, staves = '') => `<score-partwise version="4.0">
    <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>${staves}</attributes>${measures}</measure></part>
  </score-partwise>`
  /** Notes struck together, each "C4" or "C4@2" for a staff. */
  const chord = (names: string[], duration = 2) => names.map((name, index) => {
    const [pitch, staff] = name.split('@')
    return note(pitch[0], Number(pitch.slice(1)), duration, `${index > 0 ? '<chord/>' : ''}${staff ? `<staff>${staff}</staff>` : ''}`)
  }).join('')
  const kinds = (xml: string) => analysePart(parseMusicXml(xml).parts[0]).issues.map(issue => issue.kind)

  it('tries every way of sharing a chord on one staff between the hands, and says when none will do', () => {
    // Seven notes over four octaves: four in one hand and three in the other, whichever way, one hand has more than a tenth
    const part = parseMusicXml(wrap(chord(['C3', 'G3', 'E4', 'C5', 'G5', 'E6', 'C7']))).parts[0]
    expect(part.staves).toBe(1)
    const issue = analysePart(part).issues.find(found => found.kind === 'hand-split')!
    expect(issue.severity).toBe('problem')
    expect(issue.message).toContain('written on one staff')
    // With C3 to E4 in the left hand, a tenth, the right is left C5 to C7: fifteen strings. No other division does better
    expect(issue.places.map(place => place.where)).toEqual(['bar 1 (C3 G3 E4 C5 G5 E6 C7: 15 strings for one hand at the least)'])
  })

  it('says nothing where some division between the hands works', () => {
    // Two notes four octaves apart: one for each hand
    expect(kinds(wrap(chord(['C2', 'C6'])))).toEqual([])
    // Five notes within an octave: more than one hand has fingers for, but two hands share them
    expect(kinds(wrap(chord(['C4', 'D4', 'E4', 'G4', 'C5'])))).toEqual([])
    // Eight notes in two handfuls, each within a tenth
    expect(kinds(wrap(chord(['C3', 'E3', 'G3', 'C4', 'G4', 'C5', 'E5', 'G5'])))).toEqual([])
  })

  it('does the same when every note of a one-staff part is marked for staff 1', () => {
    expect(kinds(wrap(chord(['C4@1', 'D4@1', 'E4@1', 'G4@1', 'C5@1'])))).toEqual([])
    expect(kinds(wrap(chord(['C3@1', 'G3@1', 'E4@1', 'C5@1', 'G5@1', 'E6@1', 'C7@1'])))).toEqual(['hand-split'])
  })

  it('still takes the upper of two staves as one hand, though the lower is silent', () => {
    const staves = '<staves>2</staves>'
    expect(kinds(wrap(chord(['C4@1', 'D4@1', 'E4@1', 'G4@1', 'C5@1']), staves))).toEqual(['hand-notes'])
  })

  it('names the staves of a part on three, and says that the hands cannot be told from them', () => {
    const staves = '<staves>3</staves>'
    const xml = wrap(`${chord(['C5@1'], 4)}<backup><duration>4</duration></backup>${chord(['E4@2'], 4)}<backup><duration>4</duration></backup>${chord(['C2@3', 'E2@3', 'G2@3', 'C3@3', 'E3@3', 'G3@3'], 4)}`, staves)
    const part = parseMusicXml(xml).parts[0]
    expect(part.staves).toBe(3)
    const issues = analysePart(part).issues
    expect(issues.map(issue => issue.kind).sort()).toEqual(['hand-notes', 'staves'])
    expect(issues.find(issue => issue.kind === 'hand-notes')!.message).toContain('6 notes on the bottom staff')
    expect(issues.find(issue => issue.kind === 'staves')).toMatchObject({ severity: 'note' })
    expect(issues.find(issue => issue.kind === 'staves')!.message).toContain('written on 3 staves')
  })
})

describe('a tempo that makes no sense', () => {
  const xml = (direction: string) => `<score-partwise version="4.0">
    <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
    <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>${direction}${note('C', 4, 4)}</measure></part>
  </score-partwise>`
  const sound = (tempo: string) => parseMusicXml(xml(`<direction><sound tempo="${tempo}"/></direction>`)).parts[0]
  const mark = (perMinute: string) =>
    parseMusicXml(xml(`<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${perMinute}</per-minute></metronome></direction-type></direction>`)).parts[0]

  it('is not believed: the tempo is taken as not given, for the composer to say', () => {
    for (const tempo of ['1e-300', '0.01', '9', '601', '100000', '0', '-60', 'NaN', 'Infinity']) {
      expect(sound(tempo).tempoAssumed, tempo).toBe(true)
      expect(sound(tempo).tempos, tempo).toEqual([{ at: 0, bpm: 120 }])
    }
    expect(mark('100000').tempoAssumed).toBe(true)
    expect(mark('3').tempoAssumed).toBe(true)
    // So the length of the part is never a figure with three hundred noughts
    expect(secondsAt(sound('1e-300'), 4)).toBe(2)
  })

  it('is believed from ten beats a minute to six hundred', () => {
    expect(sound('10').tempos).toEqual([{ at: 0, bpm: 10 }])
    expect(sound('600').tempos).toEqual([{ at: 0, bpm: 600 }])
    expect(mark('40').tempoAssumed).toBe(false)
  })
})
