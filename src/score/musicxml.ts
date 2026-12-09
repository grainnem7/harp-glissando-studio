import { Accidental, Letter } from '../theory/harp'
import { followRepeats } from './repeats'
import { BarMarks, DEFAULT_TEMPO, ParsedScore, ScoreBar, ScoreNote, ScorePart, TempoChange, believableTempo, tooLongToCheck } from './types'

/**
 * Read a MusicXML score (the "partwise" form every notation program exports)
 * into the notes of each part. Only what the harp analysis needs is kept.
 */

const STEP_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const ALTER_ACCIDENTAL: Record<string, Accidental> = { '-1': 'flat', '0': 'natural', '1': 'sharp' }
/** The length of a metronome mark's note, in quarter notes. */
const BEAT_UNIT: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }
/** Playback instructions that send the player somewhere other than the next bar, or mark where to. */
const JUMPS = ['segno', 'coda', 'dacapo', 'dalsegno', 'tocoda', 'fine'] as const
/** The same instructions given only as words, for files that carry no playback instruction. */
const JUMP_WORDS: Array<[RegExp, Array<(typeof JUMPS)[number]>]> = [
  [/^\s*(d\.?\s*c\.?|da capo)\b/i, ['dacapo']],
  [/^\s*(d\.?\s*s\.?|dal segno)\b/i, ['dalsegno']],
  [/^\s*(to coda|al coda)\b/i, ['tocoda']],
  [/^\s*fine\s*$/i, ['fine']]
]

const child = (el: Element, name: string): Element | null => {
  for (const node of Array.from(el.children)) if (node.tagName === name) return node
  return null
}
const children = (el: Element, name: string): Element[] => Array.from(el.children).filter(node => node.tagName === name)
const text = (el: Element | null | undefined): string => el?.textContent?.trim() ?? ''
const number = (el: Element | null | undefined, fallback = 0): number => {
  const value = Number(text(el))
  return Number.isFinite(value) && text(el) !== '' ? value : fallback
}

export class ScoreReadError extends Error {}

export function parseMusicXml(xml: string): ParsedScore {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new ScoreReadError('This file is not valid MusicXML.')
  }
  const root = doc.documentElement
  if (root.tagName === 'score-timewise') {
    throw new ScoreReadError('This MusicXML file is in the rare "timewise" form. Export it again as ordinary (partwise) MusicXML.')
  }
  if (root.tagName !== 'score-partwise') {
    throw new ScoreReadError('This does not look like a MusicXML score.')
  }

  const names = new Map<string, string>()
  for (const scorePart of Array.from(root.getElementsByTagName('score-part'))) {
    const id = scorePart.getAttribute('id') ?? ''
    const name = text(child(scorePart, 'part-name')) || text(scorePart.getElementsByTagName('instrument-name')[0]) || id
    names.set(id, name.replace(/\s+/g, ' '))
  }

  const title =
    text(root.getElementsByTagName('work-title')[0]) ||
    text(root.getElementsByTagName('movement-title')[0]) ||
    text(root.querySelector('credit[page="1"] credit-words'))

  const read = children(root, 'part')
    .map((part, index) => readPart(part, names.get(part.getAttribute('id') ?? '') ?? 'Part', index))
    .filter(part => part.notes.length > 0)
  if (read.length === 0) throw new ScoreReadError('No notes were found in this file.')

  // A part of absurd length is not checked: it would take minutes, and is no piece of music.
  // If the file has other parts they are still offered, and the composer is told what was left out
  const tooLong = read.map(tooLongToCheck)
  const parts = read.filter((_, index) => tooLong[index] === null)
  const reasons = tooLong.filter((reason): reason is string => reason !== null)
  if (parts.length === 0) throw new ScoreReadError(`This file cannot be checked. ${reasons[0]}`)
  const warnings = reasons.map(reason => `${reason} It has been left out.`)
  return { title, parts, format: 'musicxml', ...(warnings.length > 0 ? { warnings } : {}) }
}

function readPart(partEl: Element, name: string, index: number): ScorePart {
  const bars: ScoreBar[] = []
  const notes: ScoreNote[] = []
  const tempos: TempoChange[] = []
  // The ending bracket bars are being read under, if any
  let bracket: number[] | undefined
  // The bracket that last ended, and the bar it ended in
  let closed: { numbers: number[]; bar: number } | undefined
  // Coda signs drawn with no playback instruction: the first says "to coda", the last is the coda
  const codaSigns: number[] = []
  // Notes waiting for the end of a tie, by pitch and staff
  const tied = new Map<string, ScoreNote>()

  let pitched = 0 // pitched <note> elements seen so far in this part
  let staves = 1 // how many staves the part says it is written on
  let divisions = 1
  let beat = 1
  let barStart = 0
  let barLength = 4

  for (const measure of children(partEl, 'measure')) {
    let cursor = 0 // quarter notes from the start of this bar
    let furthest = 0
    let lastStart = 0
    let rehearsal: string | undefined
    const barIndex = bars.length
    const marks: BarMarks = {}
    if (bracket) marks.ending = bracket
    let bracketEnds = false
    const readJumps = (sound: Element) => {
      for (const jump of JUMPS) if (sound.hasAttribute(jump)) marks[jump] = true
    }

    // A tempo that no music is played at (a crotchet every ten minutes, a hundred thousand a minute) is not believed
    const readTempo = (el: Element) => {
      const tempo = Number(el.getAttribute('tempo'))
      if (believableTempo(tempo)) tempos.push({ at: barStart + cursor, bpm: tempo })
    }

    for (const el of Array.from(measure.children)) {
      switch (el.tagName) {
        case 'attributes': {
          const div = child(el, 'divisions')
          if (div) divisions = number(div, divisions) || divisions
          staves = Math.max(staves, Math.round(number(child(el, 'staves'), 1)))
          const time = child(el, 'time')
          if (time) {
            const beats = number(child(time, 'beats'), 4)
            const beatType = number(child(time, 'beat-type'), 4) || 4
            barLength = (beats * 4) / beatType
            // In compound time (6/8, 9/8, 12/8) the beat is the dotted note
            beat = beatType === 8 && beats % 3 === 0 && beats > 3 ? 1.5 : 4 / beatType
          }
          break
        }
        case 'direction': {
          const before = tempos.length
          const sounds = Array.from(el.getElementsByTagName('sound'))
          for (const sound of sounds) {
            readTempo(sound)
            readJumps(sound)
          }
          if (!sounds.some(sound => JUMPS.some(jump => sound.hasAttribute(jump)))) {
            // Signs and words with no playback instruction beside them
            if (el.getElementsByTagName('segno').length > 0) marks.segno = true
            if (el.getElementsByTagName('coda').length > 0) codaSigns.push(barIndex)
            for (const words of Array.from(el.getElementsByTagName('words'))) {
              for (const [pattern, jumps] of JUMP_WORDS) {
                if (!pattern.test(text(words))) continue
                for (const jump of jumps) marks[jump] = true
              }
            }
          }
          // A metronome mark with no playback tempo beside it: read the mark itself
          const metronome = el.getElementsByTagName('metronome')[0]
          if (metronome && tempos.length === before) {
            const unit = BEAT_UNIT[text(child(metronome, 'beat-unit'))]
            const perMinute = Number(text(child(metronome, 'per-minute')).match(/\d+(\.\d+)?/)?.[0])
            if (unit && believableTempo(perMinute)) {
              const dotted = child(metronome, 'beat-unit-dot') ? 1.5 : 1
              tempos.push({ at: barStart + cursor, bpm: perMinute * unit * dotted })
            }
          }
          const mark = el.getElementsByTagName('rehearsal')[0]
          if (mark && text(mark)) rehearsal = text(mark)
          break
        }
        case 'sound':
          readTempo(el)
          readJumps(el)
          break
        case 'barline': {
          const repeat = child(el, 'repeat')
          if (repeat?.getAttribute('direction') === 'forward') marks.repeatStart = true
          if (repeat?.getAttribute('direction') === 'backward') {
            const times = Number(repeat.getAttribute('times'))
            // "times" is how often the passage is played in all: once means the sign is not obeyed
            marks.repeatEnd = Number.isInteger(times) && times >= 1 ? times : 2
          }
          const ending = child(el, 'ending')
          if (ending?.getAttribute('type') === 'start') {
            const numbers = (ending.getAttribute('number') ?? '').split(/[^0-9]+/).filter(Boolean).map(Number)
            // An ending with no number is the first, or the one after the ending just before it
            const follows = closed && closed.bar === barIndex - 1 ? closed.numbers.reduce((most, one) => Math.max(most, one), 0) + 1 : 1
            bracket = numbers.length > 0 ? numbers : [follows]
            marks.ending = bracket
          } else if (ending) {
            bracketEnds = true
          }
          break
        }
        case 'backup':
          cursor -= number(child(el, 'duration')) / divisions
          break
        case 'forward':
          cursor += number(child(el, 'duration')) / divisions
          furthest = Math.max(furthest, cursor)
          break
        case 'note': {
          const isGrace = child(el, 'grace') !== null
          const isChord = child(el, 'chord') !== null
          const duration = isGrace ? 0 : number(child(el, 'duration')) / divisions
          const start = isChord ? lastStart : cursor
          const pitch = child(el, 'pitch')
          // Cue notes show what another instrument plays: they are counted, to
          // keep the numbering of the file's notes, but the harpist does not play them
          const isCue = child(el, 'cue') !== null || (child(el, 'type')?.getAttribute('size') ?? '') === 'cue'

          if (pitch && isCue) pitched++
          if (pitch && !isCue) {
            const element = pitched++
            const step = text(child(pitch, 'step'))
            const alter = Math.round(number(child(pitch, 'alter')))
            const octave = number(child(pitch, 'octave'), 4)
            const midi = 12 * (octave + 1) + (STEP_SEMITONE[step] ?? 0) + alter
            const staff = number(child(el, 'staff'), 0) || undefined
            const key = `${midi}:${staff ?? 0}`
            let ties = children(el, 'tie').map(tie => tie.getAttribute('type'))
            // Some programs write only the drawn tie, not the sounding one
            if (ties.length === 0) ties = Array.from(el.getElementsByTagName('tied')).map(tie => tie.getAttribute('type'))
            const line = el.getElementsByTagName('glissando')[0] ?? el.getElementsByTagName('slide')[0]
            const lineType = line?.getAttribute('type')

            const continued = ties.includes('stop') ? tied.get(key) : undefined
            if (continued) {
              // The second half of a tie: the string is not plucked again
              continued.duration = barStart + start + duration - continued.start
              continued.source!.push(element)
              if (!ties.includes('start')) tied.delete(key)
            } else {
              const note: ScoreNote = {
                start: barStart + start,
                duration,
                midi,
                letter: step in STEP_SEMITONE ? (step as Letter) : undefined,
                accidental: ALTER_ACCIDENTAL[String(alter)],
                doubleAccidental: Math.abs(alter) > 1 || undefined,
                staff,
                bar: barIndex,
                grace: isGrace || undefined,
                harmonic: el.getElementsByTagName('harmonic').length > 0 || undefined,
                gliss: lineType === 'start' || lineType === 'stop' ? lineType : undefined,
                source: [element]
              }
              notes.push(note)
              if (ties.includes('start')) tied.set(key, note)
            }
          }

          if (!isChord) {
            lastStart = cursor
            cursor += duration
          }
          furthest = Math.max(furthest, cursor)
          break
        }
      }
    }

    // A bar is as long as its contents; an empty or whole-rest bar takes the time signature
    const length = furthest > 0 ? furthest : barLength
    bars.push({
      number: measure.getAttribute('number') ?? String(barIndex + 1),
      start: barStart,
      length,
      beat,
      rehearsal,
      marks: Object.values(marks).some(Boolean) ? marks : undefined
    })
    barStart += length
    if (bracketEnds) {
      if (bracket) closed = { numbers: bracket, bar: barIndex }
      bracket = undefined
    }
  }

  if (codaSigns.length > 0 && !bars.some(bar => bar.marks?.coda)) {
    const last = bars[codaSigns[codaSigns.length - 1]]
    last.marks = { ...last.marks, coda: true }
    if (codaSigns[0] !== codaSigns[codaSigns.length - 1] && !bars.some(bar => bar.marks?.tocoda)) {
      // The first sign stands at the bar the music leaves from
      const leave = bars[codaSigns[0]]
      leave.marks = { ...leave.marks, tocoda: true }
    }
  }

  // In time order; a grace note comes before the note it decorates
  notes.sort((a, b) => a.start - b.start || Number(Boolean(b.grace)) - Number(Boolean(a.grace)) || a.midi - b.midi)
  tempos.sort((a, b) => a.at - b.at)
  const tempoAssumed = tempos.length === 0
  if (tempoAssumed) tempos.push({ at: 0, bpm: DEFAULT_TEMPO })
  for (const note of notes) staves = Math.max(staves, note.staff ?? 1)
  return followRepeats({ name, index, twoStaves: notes.some(note => note.staff === 2), staves, bars, notes, tempos, tempoAssumed })
}

// ---------------------------------------------------------------------------
// Compressed MusicXML (.mxl): a zip archive holding the score
// ---------------------------------------------------------------------------

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new ScoreReadError('This browser cannot open compressed .mxl files. Export uncompressed MusicXML (.musicxml) instead.')
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** The score inside a compressed MusicXML (.mxl) file, as text. */
export async function unzipMusicXml(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const decoder = new TextDecoder()

  // Find the end-of-central-directory record, searching back from the end
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new ScoreReadError('This .mxl file could not be opened.')

  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  const entries: Array<{ name: string; method: number; size: number; local: number }> = []
  for (let i = 0; i < count && offset + 46 <= bytes.length; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break
    const method = view.getUint16(offset + 10, true)
    const size = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const local = view.getUint32(offset + 42, true)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    entries.push({ name, method, size, local })
    offset += 46 + nameLength + extraLength + commentLength
  }

  const read = async (entry: { method: number; size: number; local: number }): Promise<string> => {
    const nameLength = view.getUint16(entry.local + 26, true)
    const extraLength = view.getUint16(entry.local + 28, true)
    const start = entry.local + 30 + nameLength + extraLength
    const data = bytes.subarray(start, start + entry.size)
    if (entry.method === 0) return decoder.decode(data)
    if (entry.method === 8) return decoder.decode(await inflate(data))
    throw new ScoreReadError('This .mxl file uses a kind of compression that is not supported.')
  }

  // The container file names the score; otherwise take the first score-like file
  let scoreName: string | undefined
  const container = entries.find(entry => entry.name === 'META-INF/container.xml')
  if (container) {
    const match = (await read(container)).match(/full-path="([^"]+)"/)
    if (match) scoreName = match[1]
  }
  const score =
    entries.find(entry => entry.name === scoreName) ??
    entries.find(entry => !entry.name.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(entry.name))
  if (!score) throw new ScoreReadError('No score was found inside this .mxl file.')
  return read(score)
}
