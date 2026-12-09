import { describe, it, expect } from 'vitest'
import { assumedSpelling, parseMidi } from './midi'
import { ScoreReadError } from './musicxml'
import { analysePart } from './analyse'
import { analyseLeverPart } from './analyseLever'
import { reportText } from './exportMusicXml'
import { secondsAt } from './types'
import { settingToText } from '../theory/harp'
import { LEVER_TUNINGS } from '../theory/levers'

/** A variable-length quantity, as MIDI files write times. */
function variable(value: number): number[] {
  const bytes = [value & 0x7f]
  while ((value >>= 7) > 0) bytes.unshift((value & 0x7f) | 0x80)
  return bytes
}

type Event = [tick: number, ...bytes: number[]]

/** A track from events at absolute ticks. */
function track(events: Event[]): number[] {
  const sorted = [...events].sort((a, b) => a[0] - b[0])
  const body: number[] = []
  let at = 0
  for (const [tick, ...bytes] of sorted) {
    body.push(...variable(tick - at), ...bytes)
    at = tick
  }
  body.push(0, 0xff, 0x2f, 0)
  const length = body.length
  return [0x4d, 0x54, 0x72, 0x6b, (length >> 24) & 255, (length >> 16) & 255, (length >> 8) & 255, length & 255, ...body]
}

function file(tracks: number[][], division = 480, format = 1): ArrayBuffer {
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, format, 0, tracks.length, division >> 8, division & 255]
  return new Uint8Array([...header, ...tracks.flat()]).buffer
}

const text = (type: number, value: string): number[] => [0xff, type, value.length, ...[...value].map(char => char.charCodeAt(0))]
/** A note of a given length, as a note-on and a note-off. */
const note = (tick: number, key: number, length: number, channel = 0): Event[] => [
  [tick, 0x90 | channel, key, 80],
  [tick + length, 0x80 | channel, key, 0]
]
/** Tempo in quarter notes a minute, as microseconds a quarter. */
const tempo = (tick: number, bpm: number): Event => {
  const micros = Math.round(60000000 / bpm)
  return [tick, 0xff, 0x51, 3, (micros >> 16) & 255, (micros >> 8) & 255, micros & 255]
}

describe('reading a MIDI file', () => {
  const conductor = track([tempo(0, 90), [0, 0xff, 0x58, 4, 3, 2, 24, 8], tempo(1440, 60)])
  const harp = track([
    [0, ...text(0x03, 'Harp')],
    [0, 0xc0, 46],
    // A chord not quite together, then a line
    ...note(0, 60, 480), ...note(7, 64, 473), ...note(12, 67, 468),
    ...note(480, 66, 480), ...note(960, 70, 960),
    ...note(1920, 65, 480)
  ])
  const flute = track([[0, ...text(0x03, 'Flute')], ...note(0, 79, 1440, 1)])
  const score = parseMidi(file([conductor, harp, flute]))

  it('finds the tracks with notes, by name', () => {
    expect(score.format).toBe('midi')
    expect(score.parts.map(part => part.name)).toEqual(['Harp', 'Flute'])
  })

  it('reads notes in quarter notes, and a chord played by hand as a chord', () => {
    expect(score.parts[0].notes.map(n => [n.start, n.duration, n.midi, n.bar])).toEqual([
      [0, 1, 60, 0], [0, 1, 64, 0], [0, 1, 67, 0],
      [1, 1, 66, 0], [2, 2, 70, 0],
      [4, 1, 65, 1]
    ])
    // A MIDI file spells nothing: each note is given a plain name, marked as assumed
    expect(score.parts[0].notes.map(n => `${n.letter} ${n.accidental} ${n.spellingAssumed}`)).toEqual([
      'C natural true', 'E natural true', 'G natural true', 'F sharp true', 'B flat true', 'F natural true'
    ])
    expect(score.parts[0].twoStaves).toBe(false)
  })

  it('reads the tempo and the time signature', () => {
    const part = score.parts[0]
    expect(part.tempoAssumed).toBe(false)
    expect(part.tempos.map(change => [change.at, Math.round(change.bpm)])).toEqual([[0, 90], [3, 60]])
    // Bars of three quarters
    expect(part.bars.map(bar => [bar.number, bar.start, bar.length])).toEqual([['1', 0, 3], ['2', 3, 3]])
    expect(secondsAt(part, 4)).toBeCloseTo(3 * 60 / 90 + 1)
  })

  it('can be pedalled, choosing the strings itself', () => {
    const result = analysePart(score.parts[0])
    // F♯ and B♭, then F♮: one change, and nothing to respell because nothing was spelled
    expect(settingToText(result.steps[0].setting)).toBe('D♮ C♮ B♭ | E♮ F♯ G♮ A♮')
    expect(result.changes.map(change => `${change.letter} ${change.to}`)).toEqual(['F natural'])
    expect(result.respellings).toEqual([])
  })

  it('spells the notes plainly where pedallings cost the same', () => {
    // G♭ or F♯ would do as well for the pedals: with nothing written, F♯ is the name to use
    const part = parseMidi(file([track([...note(0, 62, 480), ...note(480, 66, 480), ...note(960, 69, 480), ...note(1440, 61, 480)])])).parts[0]
    expect(settingToText(analysePart(part).steps[0].setting)).toBe('D♮ C♯ B♮ | E♮ F♯ G♮ A♮')
    // E♭ and B♭ rather than D♯ and A♯
    const flats = parseMidi(file([track([...note(0, 63, 480), ...note(480, 70, 480), ...note(960, 67, 480)])])).parts[0]
    expect(settingToText(analysePart(flats).steps[0].setting)).toBe('D♮ C♮ B♭ | E♭ F♮ G♮ A♮')
  })

  it('names the notes plainly where the file has no key signature, and from the key where it has one', () => {
    const black = [61, 63, 66, 68, 70]
    const names = (events: Event[]) =>
      parseMidi(file([track([...events, ...black.flatMap((key, i) => note(i * 480, key, 480))])])).parts[0].notes.map(n => `${n.letter}${n.accidental === 'sharp' ? '♯' : n.accidental === 'flat' ? '♭' : ''}`)
    expect(names([])).toEqual(['C♯', 'E♭', 'F♯', 'A♭', 'B♭'])
    // E major, four sharps: FF 59 02 04 00
    expect(names([[0, 0xff, 0x59, 2, 4, 0]])).toEqual(['C♯', 'D♯', 'F♯', 'G♯', 'A♯'])
    // D flat major, five flats (the count is a signed byte)
    expect(names([[0, 0xff, 0x59, 2, 0xfb, 0]])).toEqual(['D♭', 'E♭', 'G♭', 'A♭', 'B♭'])
    // A minor: the leading note is G sharp, not A flat
    expect(names([[0, 0xff, 0x59, 2, 0, 1]])).toEqual(['C♯', 'E♭', 'F♯', 'G♯', 'B♭'])
    expect(assumedSpelling(65, { sharps: 7, minor: false })).toEqual({ letter: 'E', accidental: 'sharp' })
    expect(assumedSpelling(64, { sharps: -7, minor: false })).toEqual({ letter: 'F', accidental: 'flat' })
  })

  it('keeps to the assumed names unless another string saves work', () => {
    // An E flat chord, and E natural two seconds later. The old habit was to play the chord
    // as D sharp, G and B flat to save one unhurried pedal: now E flat stays E flat, and the pedal moves
    const easy = parseMidi(file([track([...note(0, 63, 480), ...note(0, 67, 480), ...note(0, 70, 480), ...note(1920, 64, 480)])])).parts[0]
    const moved = analysePart(easy)
    expect(settingToText(moved.steps[0].setting)).toBe('D♮ C♮ B♭ | E♭ F♮ G♮ A♮')
    expect(moved.changes.map(change => `${change.letter} ${change.to} ${change.verdict}`)).toEqual(['E natural fine'])
    expect(moved.respellings).toEqual([])
    // D minor: F stays on the F string, with E natural beside it
    const minor = parseMidi(file([track([62, 65, 69, 64, 65, 62, 61, 62].flatMap((key, i) => note(i * 240, key, 240)))])).parts[0]
    const plain = analysePart(minor)
    expect(plain.steps[0].setting).toMatchObject({ E: 'natural', F: 'natural', C: 'sharp' })
    expect(plain.respellings).toEqual([])
    // With no time for the pedal, the note goes to the other string after all, and the advice
    // says which note to play there: nothing was written, so there is nothing to rewrite
    const rushed = parseMidi(file([track([...note(0, 63, 120), ...note(120, 64, 120), ...note(240, 62, 480)])])).parts[0]
    const respelled = analysePart(rushed)
    expect(respelled.issues.filter(issue => issue.severity === 'problem')).toEqual([])
    expect(respelled.respellings).toHaveLength(1)
    expect(respelled.respellings[0].assumed).toBe(true)
    expect(reportText('', rushed, respelled)).toMatch(/Better played on another string\n.*: play the (E♭4 as D♯|E4 as F♭)/)
  })

  it('can be checked for lever harp', () => {
    const levers = analyseLeverPart(score.parts[0], LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open)
    expect(levers.issues.filter(issue => issue.kind === 'not-in-tuning')).toEqual([])
    expect(levers.flips.map(flip => flip.name)).toEqual(['F4 to F♮'])
    // E♭ could be the E string as tuned or the D string raised: with nothing written, the one that needs no lever
    const part = parseMidi(file([track([...note(0, 62, 480), ...note(480, 63, 480), ...note(960, 62, 480)])])).parts[0]
    const plain = analyseLeverPart(part, LEVER_TUNINGS.find(tuning => tuning.id === 'Eb')!.open)
    expect(plain.flips).toEqual([])
    expect(plain.steps[0].levers.some(Boolean)).toBe(false)
  })

  it('splits a single-track file by channel, leaves out percussion, and ends hanging notes', () => {
    const single = parseMidi(file([track([
      ...note(0, 60, 480, 0), ...note(0, 72, 480, 1), ...note(0, 36, 480, 9),
      [480, 0x91, 74, 80]
    ])], 480, 0))
    expect(single.parts.map(part => part.name)).toEqual(['Track 1 (channel 1)', 'Track 2 (channel 2)'])
    expect(single.parts[1].notes.map(n => [n.start, n.midi])).toEqual([[0, 72], [1, 74]])
    expect(single.parts[0].tempoAssumed).toBe(true)
  })

  it('offers two tracks named for the hands as one harp part, since the pedals serve both', () => {
    const right = track([[0, ...text(0x03, 'RH')], ...note(0, 77, 480), ...note(480, 78, 480)])
    const left = track([[0, ...text(0x03, 'LH')], ...note(3, 41, 960)])
    const score = parseMidi(file([right, left]))
    expect(score.parts.map(part => part.name)).toEqual(['RH + LH', 'RH', 'LH'])
    const both = score.parts[0]
    expect(both.twoStaves).toBe(true)
    // The left hand's F, a touch late, is read with the right hand's; the staves are the hands
    expect(both.notes.map(n => [n.start, n.midi, n.staff])).toEqual([[0, 41, 2], [0, 77, 1], [1, 78, 1]])
    // F is still sounding in the left hand when the right wants F sharp, which is seen only with
    // both together: it is played as G flat, so that the F pedal need not move under a sounding string
    expect(analysePart(both).steps[0].setting.G).toBe('flat')
    expect(analysePart(both).changes).toEqual([])
    // Two tracks both called Harp are its two staves, upper first
    const twins = parseMidi(file([
      track([[0, ...text(0x03, 'Harp')], ...note(0, 72, 480)]),
      track([[0, ...text(0x03, 'Harp')], ...note(0, 48, 480)])
    ]))
    expect(twins.parts.map(part => part.name)).toEqual(['Harp (both staves)', 'Harp', 'Harp'])
    expect(twins.parts[0].notes.map(n => n.staff)).toEqual([2, 1])
  })

  it('reads a note-on with no force as the end of the note, and running status', () => {
    // After the first status byte, the notes that follow leave it out
    const body = track([[0, 0x90, 60, 80], [240, 60, 0], [240, 62, 80], [480, 62, 0]])
    const part = parseMidi(file([body])).parts[0]
    expect(part.notes.map(n => [n.start, n.duration, n.midi])).toEqual([[0, 0.5, 60], [0.5, 0.5, 62]])
  })

  it('explains files it cannot read', () => {
    expect(() => parseMidi(new Uint8Array([1, 2, 3]).buffer)).toThrow(ScoreReadError)
    expect(() => parseMidi(file([track([])]))).toThrow(/No notes/)
    expect(() => parseMidi(file([track(note(0, 60, 480))], 0xe728))).toThrow(/frames/)
  })
})

describe('a part that was played in, not written', () => {
  const E3 = 52
  const F3 = 53
  const F4 = 65
  const Fs4 = 66
  const G4 = 67

  it('reads a chord played by hand as a chord at any tempo, and leaves a rolled chord rolled', () => {
    // At 180 a crotchet lasts a third of a second: 14 ticks are about 10 milliseconds
    const quick = (step: number) => parseMidi(file([track([tempo(0, 180), ...[60, 64, 67, 72].flatMap((key, i) => note(960 + i * step, key, 480))])])).parts[0]
    // Four notes each 10 ms after the last: one chord, though the last is 30 ms after the first
    expect(quick(14).notes.map(n => n.start)).toEqual([2, 2, 2, 2])
    // Each lasts from the moment the chord is taken to begin until its own key is let go
    quick(14).notes.forEach((n, i) => expect(n.duration).toBeCloseTo(1 + (i * 14) / 480))
    // Each 60 ms after the last: rolled on purpose, four notes in turn
    expect(new Set(quick(86).notes.map(n => n.start)).size).toBe(4)
    // Each 40 ms after the last is close enough to chain, but 120 ms from first to last is no block chord
    expect(new Set(quick(58).notes.map(n => n.start)).size).toBe(4)
  })

  it('lets a note sound on under the sustaining pedal', () => {
    // The key is let go after a quaver, the pedal (controller 64) after a bar
    const pedalled = parseMidi(file([track([...note(0, 60, 240), [10, 0xb0, 64, 127], [1920, 0xb0, 64, 0], ...note(1920, 62, 480)])])).parts[0]
    expect(pedalled.notes.map(n => [n.midi, n.duration])).toEqual([[60, 4], [62, 1]])
    // Struck again under the pedal, the first sounding of the string ends there
    const again = parseMidi(file([track([[0, 0xb0, 64, 127], ...note(0, 60, 240), ...note(960, 60, 240), [1920, 0xb0, 64, 0]])])).parts[0]
    expect(again.notes.map(n => [n.start, n.duration])).toEqual([[0, 2], [2, 2]])
    // A pedal never let up holds to the end of the track
    const held = parseMidi(file([track([[0, 0xb0, 64, 127], ...note(0, 60, 240), ...note(960, 64, 480)])])).parts[0]
    expect(held.notes.map(n => [n.midi, n.duration])).toEqual([[60, 3], [64, 1]])
  })

  it('does not take a note held a moment into the next for one that sounds on', () => {
    // E and F held in the bass, then F sharp with G: the F pedal has to move. At 120 a tick is about a millisecond.
    const overlapping = (ticks: number) =>
      analysePart(parseMidi(file([track([...note(0, E3, 960 + ticks), ...note(0, F3, 960 + ticks), ...note(960, Fs4, 480), ...note(960, G4, 480)])])).parts[0])
    // Let go 40 ms after the F sharp is struck: only the player's legato
    expect(overlapping(40).changes.map(change => `${change.letter} ${change.ringing}`)).toEqual(['F false'])
    expect(overlapping(40).issues.some(issue => issue.kind === 'ringing')).toBe(false)
    // Held a third of a second into it: the F is meant to sound on
    expect(overlapping(340).changes.map(change => `${change.letter} ${change.ringing}`)).toEqual(['F true'])
  })

  it('names a note played a moment before the barline in the bar it belongs to', () => {
    // F with E on the first downbeat; F sharp with G 12 milliseconds before the second
    const early = parseMidi(file([track([...note(0, 64, 480), ...note(0, F4, 480), ...note(1920 - 12, Fs4, 480), ...note(1920 - 12, G4, 480)])])).parts[0]
    expect(early.notes.map(n => n.bar)).toEqual([0, 0, 1, 1])
    const result = analysePart(early)
    expect(result.changes.map(change => change.where)).toEqual(['bar 2'])
    expect(result.steps.map(step => step.label)).toEqual(['Start', 'Bar 2'])
    // A semiquaver before the barline is a semiquaver before the barline
    const upbeat = parseMidi(file([track([...note(0, 64, 480), ...note(0, F4, 480), ...note(1920 - 120, Fs4, 480), ...note(1920 - 120, G4, 480)])])).parts[0]
    expect(analysePart(upbeat).changes.map(change => change.where)).toEqual(['bar 1, beat 4'])
  })

  it('refuses a file that makes no sense, and says why', () => {
    // A stray note a hundred thousand bars after the end
    const stray = () => parseMidi(file([track([...note(0, 60, 480), ...note(100000 * 1920, 62, 480)])]))
    expect(stray).toThrow(ScoreReadError)
    expect(stray).toThrow(/more than 20,000 bars/)
    // A time signature whose lower figure is two to the power of 255
    const absurd = () => parseMidi(file([track([[0, 0xff, 0x58, 4, 4, 255, 24, 8], ...note(0, 60, 480)])]))
    expect(absurd).toThrow(ScoreReadError)
    expect(absurd).toThrow(/time signature/)
  })
})

describe('a MIDI file that is damaged or absurd', () => {
  const tune = [...note(0, 60, 480), ...note(480, 62, 480), ...note(960, 64, 480), ...note(1440, 65, 480)]

  it('is read as far as it goes when it stops short, and says so', () => {
    const whole = file([track([tempo(0, 100), ...tune])])
    expect(parseMidi(whole).warnings).toBeUndefined()
    // The last note and the end of the track are missing
    const cut = parseMidi(whole.slice(0, whole.byteLength - 12))
    expect(cut.parts[0].notes.map(n => n.midi)).toEqual([60, 62, 64])
    expect(cut.warnings).toHaveLength(1)
    expect(cut.warnings![0]).toMatch(/stops in the middle of a track/)
    // Cut off inside the heading of a second track: the first is all there, the second is not
    const two = file([track([tempo(0, 100), ...tune]), track(tune)])
    const lost = parseMidi(two.slice(0, whole.byteLength + 5))
    expect(lost.parts).toHaveLength(1)
    expect(lost.warnings).toHaveLength(1)
  })

  it('says that a file cut off before its first note was cut off', () => {
    const whole = file([track(tune)])
    expect(() => parseMidi(whole.slice(0, 18))).toThrow(/cut short/)
  })

  it('does not believe a tempo that no music is played at', () => {
    // A microsecond to the crotchet: sixty million crotchets a minute
    const absurd = parseMidi(file([track([[0, 0xff, 0x51, 3, 0, 0, 1], ...tune])])).parts[0]
    expect(absurd.tempoAssumed).toBe(true)
    expect(absurd.tempos).toEqual([{ at: 0, bpm: 120 }])
    // Among sensible tempos, the absurd one is passed over
    const mixed = parseMidi(file([track([tempo(0, 90), [480, 0xff, 0x51, 3, 0, 0, 1], ...tune])])).parts[0]
    expect(mixed.tempos.map(change => Math.round(change.bpm))).toEqual([90])
  })

  /** A track of so many notes a semiquaver apart, written out directly. */
  const longTrack = (count: number): number[] => {
    const body: number[] = []
    for (let i = 0; i < count; i++) body.push(0, 0x90, 48 + (i % 24), 80, 120, 0x80, 48 + (i % 24), 0)
    body.push(0, 0xff, 0x2f, 0)
    return [0x4d, 0x54, 0x72, 0x6b, (body.length >> 24) & 255, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255].concat(body)
  }
  const bytesOf = (tracks: number[][]): ArrayBuffer => {
    const bytes = new Uint8Array(14 + tracks.reduce((sum, one) => sum + one.length, 0))
    bytes.set([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, 0x01, 0xe0])
    let at = 14
    for (const one of tracks) {
      bytes.set(one, at)
      at += one.length
    }
    return bytes.buffer
  }

  it('reads a very long part, as long as any piece of music could be', () => {
    const part = parseMidi(bytesOf([longTrack(50000)])).parts[0]
    expect(part.notes).toHaveLength(50000)
    expect(part.bars).toHaveLength(3125)
  })

  it('says that two hundred thousand notes are too many to check, and why', () => {
    const absurd = () => parseMidi(bytesOf([longTrack(200000)]))
    expect(absurd).toThrow(ScoreReadError)
    expect(absurd).toThrow(/200,000 notes in 12,500 bars.*the most is 50,000 notes/)
    // Beside a track of sensible length, the absurd one is left out and the composer told
    const mixed = parseMidi(bytesOf([longTrack(200000), track(tune)]))
    expect(mixed.parts.map(part => part.notes.length)).toEqual([4])
    expect(mixed.warnings).toHaveLength(1)
    expect(mixed.warnings![0]).toMatch(/200,000 notes.*It has been left out\./)
  })
})
