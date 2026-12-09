// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { ScoreReadError, parseMusicXml } from './musicxml'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { leverChangeText, markedLeverMusicXml, markedLeverPart, markedMusicXml } from './exportMusicXml'
import { playingOrder } from './repeats'
import { BarMarks, ScoreBar, describePosition, describeRun, foldRepeatedSteps, secondsAt } from './types'
import { LEVER_TUNINGS } from '../theory/levers'

/** Bars with the given signs, to check only the order they are played in. */
const bars = (...marks: Array<BarMarks | null>): ScoreBar[] =>
  marks.map((mark, index) => ({ number: String(index + 1), start: index * 4, length: 4, beat: 1, marks: mark ?? undefined }))
/** The order as bar numbers, the way a player would read it out. */
const order = (...marks: Array<BarMarks | null>) => playingOrder(bars(...marks))?.map(index => index + 1).join(' ')

describe('the order bars are played in', () => {
  it('plays a repeated passage twice, from the start or from the repeat sign', () => {
    expect(order(null, { repeatEnd: 2 }, null)).toBe('1 2 1 2 3')
    expect(order(null, { repeatStart: true }, { repeatEnd: 2 }, null)).toBe('1 2 3 2 3 4')
    expect(order({ repeatEnd: 2 }, { repeatStart: true }, { repeatEnd: 2 })).toBe('1 1 2 3 2 3')
  })

  it('plays a passage as many times as the repeat sign says', () => {
    expect(order({ repeatEnd: 3 }, null)).toBe('1 1 1 2')
  })

  it('takes each ending on its own time through', () => {
    const first = [1]
    const second = [2]
    expect(order(null, { ending: first, repeatEnd: 2 }, { ending: second }, null)).toBe('1 2 1 3 4')
    // Endings of two bars, and one that serves the first two times of three
    const long = [1]
    expect(order(null, { ending: long }, { ending: long, repeatEnd: 2 }, { ending: second }, null)).toBe('1 2 3 1 4 5')
    const both = [1, 2]
    expect(order(null, { ending: both, repeatEnd: 2 }, { ending: [3] }, null)).toBe('1 2 1 2 1 3 4')
  })

  it('takes three endings and more, each on its own times through', () => {
    const first = [1]
    const second = [2, 4]
    const third = [3]
    expect(order(null, { ending: first, repeatEnd: 2 }, { ending: second, repeatEnd: 2 }, { ending: third, repeatEnd: 2 }, { ending: [5] }, null))
      .toBe('1 2 1 3 1 4 1 3 1 5 6')
  })

  it('plays a repeat inside a repeat, and inside an ending', () => {
    // |: 1 |: 2 :| 3 :| 4
    expect(order({ repeatStart: true }, { repeatStart: true, repeatEnd: 2 }, { repeatEnd: 2 }, null)).toBe('1 2 2 3 1 2 2 3 4')
    // A first ending of three bars with a repeated bar inside it, and a second that begins with one
    const first = [1]
    const second = [2]
    expect(order(
      null,
      { ending: first }, { ending: first, repeatStart: true, repeatEnd: 2 }, { ending: first, repeatEnd: 2 },
      { ending: second, repeatStart: true, repeatEnd: 2 }, { ending: second },
      null
    )).toBe('1 2 3 3 4 1 5 5 6 7')
    // A new repeat that begins in the last ending and runs on past it
    expect(order({ repeatStart: true }, { ending: first, repeatEnd: 2 }, { ending: second, repeatStart: true }, { repeatEnd: 2 }, null))
      .toBe('1 2 1 3 4 3 4 5')
  })

  it('does not obey a repeat sign marked to be played once', () => {
    expect(order(null, { repeatEnd: 1 }, null)).toBe('1 2 3')
  })

  it('starts afresh after the last ending', () => {
    // The second repeat has no start sign of its own: it goes back to the bar after the endings
    expect(order(null, { ending: [1], repeatEnd: 2 }, { ending: [2] }, null, { repeatEnd: 2 })).toBe('1 2 1 3 4 5 4 5')
  })

  it('goes back for a da capo and stops at the fine, without repeating again', () => {
    expect(order(null, { fine: true }, null, { dacapo: true })).toBe('1 2 3 4 1 2')
    expect(order({ repeatEnd: 2 }, { fine: true }, { dacapo: true })).toBe('1 1 2 3 1 2')
    // Only the last ending is played after going back
    expect(order(null, { ending: [1], repeatEnd: 2 }, { ending: [2], fine: true }, { dacapo: true })).toBe('1 2 1 3 4 1 3')
  })

  it('goes back to the sign, and on to the coda', () => {
    expect(order(null, { segno: true }, { tocoda: true }, { dalsegno: true }, { coda: true }, null)).toBe('1 2 3 4 2 3 5 6')
    expect(order({ tocoda: true }, { dacapo: true }, { coda: true })).toBe('1 2 1 3')
  })

  it('gives up on signs that lead nowhere', () => {
    expect(playingOrder(bars(null, { dalsegno: true }))).toBeNull()
    expect(playingOrder(bars({ tocoda: true }, { dacapo: true }))).toBeNull()
  })
})

const wrap = (measures: string) => `<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
  <part id="P1">${measures}</part>
</score-partwise>`
const first = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
const note = (step: string, octave: number, duration: number, alter = 0) =>
  `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${duration}</duration></note>`
const back = '<barline location="right"><repeat direction="backward"/></barline>'

describe('reading a part with repeats', () => {
  it('lays the notes out as they are played, and says which time through', () => {
    const part = parseMusicXml(wrap(`
      <measure number="1">${first}<sound tempo="60"/>${note('C', 4, 4)}</measure>
      <measure number="2"><sound tempo="120"/>${note('D', 4, 4)}${back}</measure>
      <measure number="3">${note('E', 4, 4)}</measure>`)).parts[0]
    expect(part.repeats).toBe('followed')
    expect(part.writtenBars).toBe(3)
    expect(part.bars.map(bar => [bar.number, bar.start, bar.pass])).toEqual([['1', 0, 1], ['2', 4, 1], ['1', 8, 2], ['2', 12, 2], ['3', 16, undefined]])
    expect(part.notes.map(n => [n.midi, n.start, n.source])).toEqual([[60, 0, [0]], [62, 4, [1]], [60, 8, [0]], [62, 12, [1]], [64, 16, [2]]])
    expect(describePosition(part, 1)).toBe('bar 1, beat 2')
    expect(describePosition(part, 9)).toBe('bar 1, beat 2, 2nd time')
    expect(describePosition(part, 16)).toBe('bar 3')
    // Going back to bar 1 goes back to its tempo
    expect(part.tempos).toEqual([{ at: 0, bpm: 60 }, { at: 4, bpm: 120 }, { at: 8, bpm: 60 }, { at: 12, bpm: 120 }])
    expect(secondsAt(part, 16)).toBeCloseTo(4 + 2 + 4 + 2)
    expect(analysePart(part).barCount).toBe(3)
  })

  it('reads endings, and jumps given as playback instructions or only as words', () => {
    const ending = (number: string, type: string, repeat = '') =>
      `<barline location="${type === 'start' ? 'left' : 'right'}"><ending number="${number}" type="${type}"/>${repeat}</barline>`
    const endings = parseMusicXml(wrap(`
      <measure number="1">${first}${note('C', 4, 4)}</measure>
      <measure number="2">${ending('1', 'start')}${note('D', 4, 4)}${ending('1', 'stop', '<repeat direction="backward"/>')}</measure>
      <measure number="3">${ending('2', 'start')}${note('E', 4, 4)}${ending('2', 'discontinue')}</measure>`)).parts[0]
    expect(endings.bars.map(bar => bar.number).join(' ')).toBe('1 2 1 3')

    const jump = (fine: string, capo: string) => parseMusicXml(wrap(`
      <measure number="1">${first}${note('C', 4, 4)}${fine}</measure>
      <measure number="2">${note('D', 4, 4)}${capo}</measure>`)).parts[0]
    const words = (text: string) => `<direction><direction-type><words>${text}</words></direction-type></direction>`
    expect(jump('<sound fine="yes"/>', '<sound dacapo="yes"/>').bars.map(bar => bar.number).join(' ')).toBe('1 2 1')
    expect(jump(words('Fine'), words('D.C. al Fine')).bars.map(bar => bar.number).join(' ')).toBe('1 2 1')
  })

  it('numbers endings that have no number by their order', () => {
    const ending = (type: string, repeat = '') =>
      `<barline location="${type === 'start' ? 'left' : 'right'}"><ending number="" type="${type}"/>${repeat}</barline>`
    const part = parseMusicXml(wrap(`
      <measure number="1">${first}${note('C', 4, 4)}</measure>
      <measure number="2">${ending('start')}${note('D', 4, 4)}${ending('stop', '<repeat direction="backward"/>')}</measure>
      <measure number="3">${ending('start')}${note('E', 4, 4)}${ending('discontinue')}</measure>
      <measure number="4">${note('F', 4, 4)}</measure>`)).parts[0]
    expect(part.bars.map(bar => bar.number).join(' ')).toBe('1 2 1 3 4')
  })

  it('says so when the signs cannot be followed, and reads straight through', () => {
    const part = parseMusicXml(wrap(`
      <measure number="1">${first}${note('C', 4, 4)}</measure>
      <measure number="2">${note('D', 4, 4)}<sound dalsegno="segno"/></measure>`)).parts[0]
    expect(part.repeats).toBe('unclear')
    expect(part.bars).toHaveLength(2)
    expect(analysePart(part).issues.find(issue => issue.kind === 'repeats')).toMatchObject({ severity: 'note' })
  })

  it('leaves a part without repeats alone', () => {
    const part = parseMusicXml(wrap(`<measure number="1">${first}${note('C', 4, 4)}</measure>`)).parts[0]
    expect(part.repeats).toBeUndefined()
    expect(part.bars[0].pass).toBeUndefined()
  })
})

describe('checking a part with repeats', () => {
  // Bar 1 needs F natural, bar 2 ends on F sharp: going back, the F pedal has one beat
  const xml = wrap(`
    <measure number="1">${first}<sound tempo="120"/>${note('F', 4, 1)}${note('G', 4, 1)}${note('A', 4, 1)}${note('G', 4, 1)}</measure>
    <measure number="2">${note('G', 4, 1)}${note('A', 4, 1)}${note('G', 4, 1)}${note('F', 4, 1, 1)}${back}</measure>
    <measure number="3">${note('G', 4, 4)}</measure>`)
  const part = parseMusicXml(xml).parts[0]
  const analysis = analysePart(part, { keepSpelling: true })

  it('finds the pedal change that going back needs', () => {
    expect(analysis.steps.map(step => step.label)).toEqual(['Start', 'Bar 2, beat 4', 'Bar 1, 2nd time', 'Bar 2, beat 4, 2nd time'])
    const back = analysis.changes.find(change => change.where === 'bar 1, 2nd time')!
    expect(back).toMatchObject({ letter: 'F', to: 'natural', verdict: 'tight' })
    expect(back.seconds).toBeCloseTo(0.5)
    // The change to F sharp is the same both times: the second need not be spelled out again
    expect(analysis.steps.map(step => Boolean(step.again))).toEqual([false, false, false, true])
    expect(foldRepeatedSteps(analysis.steps.slice(1)).map(row => (Array.isArray(row) ? describeRun(row) : row.label)))
      .toEqual(['Bar 2, beat 4', 'Bar 1, 2nd time', 'Bar 2, 2nd time'])
  })

  it('says once a respelling that holds every time through, and which time one that does not', () => {
    // C sharp between two C naturals is better played as D flat, both times through
    const twice = parseMusicXml(wrap(`
      <measure number="1">${first}<sound tempo="120"/>${note('C', 4, 1)}${note('C', 4, 1, 1)}${note('C', 4, 1)}${note('E', 4, 1)}${back}</measure>`)).parts[0]
    const found = analysePart(twice).respellings
    expect(found.map(respelling => `${respelling.where}: ${respelling.written} as ${respelling.playAs}`))
      .toEqual(['bar 1, beat 2: C♯ as D♭', 'bar 1, beat 2: C♯ as D♭'])
  })

  it('says once what happens the same way each time, and separately what happens only on going back', () => {
    const tight = analysis.issues.find(issue => issue.kind === 'tight')!
    expect(tight.places.map(place => place.where)).toEqual(['bar 1, 2nd time (F♮ in 0.5 s)'])
    // The change to F sharp has plenty of time both times: nothing to say
    expect(analysis.issues.filter(issue => issue.kind === 'too-fast')).toEqual([])
  })

  it('marks in the part which time through a change belongs to', () => {
    const marked = markedMusicXml(xml, part, analysis)
    // F sharp is needed both times: written once, plainly
    expect(marked.match(/<words>F♯<\/words>/g)).toHaveLength(1)
    // F natural is set again only on going back: F sharp is the last note before the repeat sign,
    // so the change is written at bar 1, for the second time through. The opening setting is
    // written on that note too: the change goes under it, set apart, and not beside it as a second text
    expect(marked).toMatch(/<words>[^<]+\n\n2nd time: F♮<\/words>/)
    expect(marked.indexOf('2nd time: F♮')).toBeLessThan(marked.indexOf('<measure number="2">'))
    // The marked copy still has its repeat and reads the same
    expect(parseMusicXml(marked).parts[0].notes.map(n => n.midi)).toEqual(part.notes.map(n => n.midi))
  })

  it('finds the lever that going back needs', () => {
    // In E flat tuning no other string can sound F natural, so the F lever has to come down again
    const levers = analyseLeverPart(part, LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open)
    expect(levers.flips.filter(flip => flip.string === 17).map(flip => [flip.name, flip.where])).toEqual([
      ['F4 to F♯', 'bar 2, beat 4'],
      ['F4 to F♮', 'bar 1, 2nd time'],
      ['F4 to F♯', 'bar 2, beat 4, 2nd time']
    ])
  })

  it('plays a note on the neighbouring string every time through, where that saves a lever with no time for it', () => {
    // Tuned in C, the E string raised sounds F: played there both times, the F string can stay at F sharp
    const levers = analyseLeverPart(part, LEVER_TUNINGS.find(tuning => tuning.id === 'C')!.open)
    expect(levers.flips).toEqual([])
    expect(levers.issues.filter(issue => issue.severity === 'problem')).toEqual([])
    const respell = levers.issues.find(issue => issue.kind === 'respell')!
    // The note is named with its octave
    expect(respell.places.map(place => place.where)).toEqual(['bar 1 (F4 as E♯)'])
    // The E string is raised from the start, and the F string too
    expect(levers.steps[0].levers[16]).toBe(true)
    expect(levers.steps[0].levers[17]).toBe(true)
  })

  it('writes the lever changes into the part, each with its octave', () => {
    expect(leverChangeText('F4 to F♯')).toBe('F♯4')
    const levers = analyseLeverPart(part, LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open)
    const marked = markedLeverMusicXml(xml, part, levers, 'Lever harp tuned in E♭ major\nLevers up: every A')
    expect(marked).toContain('<words>Lever harp tuned in E♭ major\nLevers up: every A</words>')
    // How the harp is set stands over the first bar; the changes go under the staff, each a marking of its own
    expect(marked).toMatch(/<direction placement="above"[^>]*><direction-type><words>Lever harp tuned/)
    expect(marked.match(/<direction placement="above"/g)).toHaveLength(1)
    // Raised both times through, so written once; lowered again only on going back
    expect(marked.match(/<words>F♯4<\/words>/g)).toHaveLength(1)
    expect(marked).toContain('<words>2nd time: F♮4</words>')
    expect(parseMusicXml(marked).parts[0].notes.map(n => n.midi)).toEqual(part.notes.map(n => n.midi))
  })
})

describe('a part of absurd length', () => {
  const bar = (number: number, extra = '') => `<measure number="${number}">${number === 1 ? first : ''}${note('C', 4, 1)}${note('D', 4, 1)}${note('E', 4, 1)}${note('F', 4, 1)}${extra}</measure>`
  const thirty = (times: number) => Array.from({ length: 30 }, (_, index) => bar(index + 1, index === 29 ? `<barline location="right"><repeat direction="backward" times="${times}"/></barline>` : '')).join('')
  const partOf = (id: string, measures: string) => `<part id="${id}">${measures}</part>`
  const file = (...parts: string[]) => `<score-partwise version="4.0">
    <part-list>${parts.map((_, index) => `<score-part id="P${index + 1}"><part-name>${index === 0 ? 'Harp' : 'Flute'}</part-name></score-part>`).join('')}</part-list>
    ${parts.map((measures, index) => partOf(`P${index + 1}`, measures)).join('')}
  </score-partwise>`

  it('is refused, with the reason: thirty bars played five hundred times', () => {
    const absurd = () => parseMusicXml(file(thirty(500)))
    expect(absurd).toThrow(ScoreReadError)
    expect(absurd).toThrow(/"Harp" runs to 60,000 notes in 15,000 bars once its repeats are played \(it is 30 bars on paper\)/)
    expect(absurd).toThrow(/repeat sign/)
  })

  it('is read when the repeats are such as music has', () => {
    const part = parseMusicXml(file(thirty(4))).parts[0]
    expect(part.bars).toHaveLength(120)
    expect(part.notes).toHaveLength(480)
  })

  it('is left out, and the composer told, where the file has another part that can be checked', () => {
    const score = parseMusicXml(file(thirty(500), thirty(2)))
    expect(score.parts.map(part => [part.name, part.index, part.bars.length])).toEqual([['Flute', 1, 60]])
    expect(score.warnings).toHaveLength(1)
    expect(score.warnings![0]).toMatch(/"Harp" runs to 60,000 notes.*It has been left out\./)
    expect(parseMusicXml(file(thirty(2))).warnings).toBeUndefined()
  })
})

describe('a note that wants a different string each time through a repeat, on a lever harp', () => {
  // E naturals, then a passage played twice that begins on E flat and ends on two D naturals. The first
  // time the E string has just sounded E natural, so the E flat is better taken as D sharp; the second
  // time the D string has just sounded D natural, so it is better taken as written
  const four = (...steps: Array<[string, number]>) => steps.map(([step, alter]) => note(step[0], Number(step[1]), 1, alter)).join('')
  const xml = wrap(`
    <measure number="1">${first}<sound tempo="120"/>${four(['E4', 0], ['E4', 0], ['E4', 0], ['E4', 0])}</measure>
    <measure number="2"><barline location="left"><repeat direction="forward"/></barline>${four(['E4', -1], ['F4', 0], ['G4', 0], ['F4', 0])}</measure>
    <measure number="3">${four(['G4', 0], ['F4', 0], ['G4', 0], ['B4', -1])}</measure>
    <measure number="4">${four(['C5', 0], ['B4', -1], ['D4', 0], ['D4', 0])}${back}</measure>
    <measure number="5">${note('E', 4, 4, -1)}</measure>`)
  const part = parseMusicXml(xml).parts[0]
  const Eb = LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open
  const levers = analyseLeverPart(part, Eb)

  it('is played each way in turn, where one way for both leaves a lever with no time', () => {
    expect(levers.issues.filter(issue => issue.severity === 'problem')).toEqual([])
    // Two flips, each with bars to spare
    expect(levers.flips.map(flip => [flip.name, flip.where, flip.verdict])).toEqual([
      ['D4 to D♮', 'bar 4, beat 3', 'fine'],
      ['E4 to E♭', 'bar 2, 2nd time', 'fine']
    ])
    const said = levers.issues.find(issue => issue.kind === 'respell-by-time')!
    expect(said.severity).toBe('note')
    expect(said.places.map(place => place.where)).toEqual(['bar 2 (E♭4: 1st time play as D♯, 2nd time as written)'])
    expect(levers.byTime).toEqual([{ at: 4, note: 4, text: '1st time play as D♯, 2nd time as written' }])
    // The one playing on the D string is marked as not to be rewritten, and nothing says to rewrite it
    expect(levers.respellings).toHaveLength(1)
    expect(levers.respellings[0]).toMatchObject({ note: 4, letter: 'D', accidental: 'sharp', someTimes: true })
    expect(levers.issues.some(issue => issue.kind === 'respell')).toBe(false)
  })

  it('is left as written in the marked part, with the instruction over the note', () => {
    const { xml: marked, markings } = markedLeverPart(xml, part, levers, 'Lever harp tuned in E♭ major')
    // Still E flat on paper
    expect(parseMusicXml(marked).parts[0].notes.map(n => `${n.letter}${n.accidental}`)).toEqual(part.notes.map(n => `${n.letter}${n.accidental}`))
    expect(marked).toMatch(/<direction placement="above"[^>]*><direction-type><words>1st time play as D♯, 2nd time as written<\/words><\/direction-type><\/direction><note><pitch><step>E<\/step><alter>-1<\/alter>/)
    const instruction = markings.find(marking => marking.playAs)!
    expect(instruction).toMatchObject({ kind: 'change', text: '1st time play as D♯, 2nd time as written', at: 4, flipped: [] })
    expect(marked).toContain(`id="${instruction.directions[0]}"`)
  })

  it('is not tried where every time through can be played one way', () => {
    // The same passage without the E naturals before it: E flat as written both times
    const plain = parseMusicXml(xml.replace(/<measure number="1">.*?<\/measure>/s, `<measure number="1">${first}<sound tempo="120"/>${four(['G4', 0], ['G4', 0], ['G4', 0], ['G4', 0])}</measure>`)).parts[0]
    const result = analyseLeverPart(plain, Eb)
    expect(result.byTime).toBeUndefined()
    expect(result.respellings).toEqual([])
  })
})
