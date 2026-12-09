import { Accidental, Letter } from '../theory/harp'
import { ScoreReadError } from './musicxml'
import { DEFAULT_TEMPO, MOST_BARS, ParsedScore, ScoreBar, ScoreNote, ScorePart, TempoChange, believableTempo, secondsAt, tooLongToCheck } from './types'

/**
 * Read a standard MIDI file, as a sequencer exports it, into the notes of each
 * track. A MIDI file says which keys were pressed and when, and nothing of how
 * the notes are spelled or which hand plays them. So each note is given the
 * name its key signature gives it (or the plainest name, where the file has no
 * key signature) and marked as assumed: the pedalling keeps to those names
 * unless another string saves work, as it does for a written part.
 */

/**
 * Notes struck within this many seconds of the one before are one chord: a
 * chord played by hand is never quite together.
 */
const TOGETHER_SECONDS = 0.05
/**
 * A run of notes each close on the one before, but spread over more than this
 * many seconds from first to last, is not a chord played together: it is a
 * chord rolled on purpose, or a quick run, and its notes keep their own times.
 */
const CHORD_SPREAD_SECONDS = 0.08
/** Within such a roll or run, notes closer than this are still struck together. */
const SAME_INSTANT_SECONDS = 0.012
/** Places in a part read from a MIDI file are named to the nearest semiquaver. */
const SNAP = 0.25
/** General MIDI program 47, "Orchestral Harp", counting from 0. */
const HARP_PROGRAM = 46
/** Controller 64, the sustaining pedal of a keyboard: at 64 or above it is down. */
const SUSTAIN = 64

/** A key signature: how many sharps (flats if negative), and whether the key is minor. */
interface KeySignature {
  at: number
  sharps: number
  minor: boolean
}

const FIFTHS: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const ALTERED: Accidental[] = ['flat', 'natural', 'sharp']

/**
 * The name a key of the keyboard is given when the file does not say. Names
 * lie along the line of fifths (… A♭ E♭ B♭ F C G D A E B F♯ C♯ G♯ …): the
 * twelve nearest the key are used, one more to the sharp side in a minor key
 * for its leading note. With no key signature that gives the plainest names:
 * C♯, E♭, F♯, A♭ and B♭.
 */
export function assumedSpelling(midi: number, key?: Pick<KeySignature, 'sharps' | 'minor'>): { letter: Letter; accidental: Accidental } {
  const lowest = (key?.sharps ?? 0) - (key?.minor ? 3 : 4)
  // Where the pitch falls on the line of fifths, counting C as 0, within the twelve places from `lowest`
  let place = (((midi % 12) * 7 - lowest) % 12 + 12) % 12 + lowest
  // Past F♭ or B♯ there are only double flats and sharps: take the name from the other end
  if (place < -8) place += 12
  if (place > 12) place -= 12
  return { letter: FIFTHS[(((place + 1) % 7) + 7) % 7], accidental: ALTERED[Math.floor((place + 1) / 7) + 1] }
}

interface RawNote {
  start: number
  end: number
  key: number
}

interface Track {
  name: string
  harp: boolean
  notes: RawNote[]
}

export function parseMidi(buffer: ArrayBuffer): ParsedScore {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const tag = (offset: number) => String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
  if (bytes.length < 14 || tag(0) !== 'MThd') throw new ScoreReadError('This is not a MIDI file.')

  const division = view.getUint16(12)
  if (division & 0x8000 || division === 0) {
    throw new ScoreReadError('This MIDI file keeps time in film frames, not beats. Export it again with timing in bars and beats.')
  }

  const tempos: TempoChange[] = []
  const signatures: Array<{ at: number; beats: number; beatType: number }> = []
  const keys: KeySignature[] = []
  const tracks: Track[] = []
  const decoder = new TextDecoder()

  // A file that stops before its end (a download cut off, a disk that filled)
  // is read as far as it goes: but the composer must be told that it is not all there
  let cutShort = false
  let offset = 8 + view.getUint32(4)
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset + 4)
    const end = Math.min(bytes.length, offset + 8 + length)
    // A track that runs past the end of the file and never reaches its closing mark has lost its end
    if (tag(offset) === 'MTrk' && !readTrack(offset + 8, end) && offset + 8 + length > bytes.length) cutShort = true
    offset = end
  }
  // What is left is too short to be the start of a track
  if (offset < bytes.length) cutShort = true

  /** Read one track. True if it ends as a track should, with its closing mark. */
  function readTrack(start: number, end: number): boolean {
    let p = start
    let tick = 0
    let status = 0
    let name = ''
    let closed = false
    // One list of notes for each channel: a file of the single-track kind holds every instrument in one track
    // `open` holds the keys that are down and when each went down; `held`, the notes whose keys have been
    // let go while the sustaining pedal is down, which sound on until it comes up
    const channels = new Map<number, { harp: boolean; notes: RawNote[]; open: Map<number, number>; held: Map<number, number>; pedal: boolean }>()
    const channel = (number: number) => {
      let found = channels.get(number)
      if (!found) channels.set(number, (found = { harp: false, notes: [], open: new Map(), held: new Map(), pedal: false }))
      return found
    }
    const variable = () => {
      let value = 0
      while (p < end) {
        const byte = bytes[p++]
        value = value * 128 + (byte & 0x7f)
        if (!(byte & 0x80)) break
      }
      return value
    }

    while (p < end) {
      tick += variable()
      if (p >= end) break
      if (bytes[p] & 0x80) status = bytes[p++]
      const at = tick / division

      if (status === 0xff) {
        const type = bytes[p++]
        const length = variable()
        const data = bytes.subarray(p, p + length)
        p += length
        if (type === 0x51 && length === 3) {
          const micros = (data[0] << 16) | (data[1] << 8) | data[2]
          // (A tempo no music is played at is not believed: see believableTempo)
          if (micros > 0 && believableTempo(60000000 / micros)) tempos.push({ at, bpm: 60000000 / micros })
        } else if (type === 0x58 && length >= 2) {
          // The lower figure is given as a power of two. Nothing shorter than a 128th note is ever the beat
          if (data[1] > 7) {
            throw new ScoreReadError('This MIDI file gives a time signature that makes no sense, so its bars cannot be counted. The file is probably damaged: export it again.')
          }
          signatures.push({ at, beats: data[0] || 4, beatType: 2 ** data[1] })
        } else if (type === 0x59 && length >= 2) {
          const sharps = data[0] > 127 ? data[0] - 256 : data[0]
          if (Math.abs(sharps) <= 7) keys.push({ at, sharps, minor: data[1] === 1 })
        } else if ((type === 0x03 || type === 0x04) && !name) {
          name = decoder.decode(data).replace(/\0/g, '').trim()
        } else if (type === 0x2f) {
          closed = true
          break
        }
      } else if (status === 0xf0 || status === 0xf7) {
        // The length is read first: reading it moves on past its own bytes
        const length = variable()
        p += length
      } else {
        const kind = status & 0xf0
        const on = channel(status & 0x0f)
        if (kind === 0x90 || kind === 0x80) {
          const key = bytes[p++]
          const velocity = bytes[p++]
          const striking = kind === 0x90 && velocity > 0
          const began = on.open.get(key)
          if (began !== undefined) {
            on.open.delete(key)
            // A key let go under the sustaining pedal sounds on until the pedal comes up
            if (on.pedal && !striking) on.held.set(key, began)
            // A key struck again while it sounds ends the earlier note
            else on.notes.push({ start: began, end: at, key })
          }
          if (striking) {
            const sustained = on.held.get(key)
            if (sustained !== undefined) {
              on.notes.push({ start: sustained, end: at, key })
              on.held.delete(key)
            }
            on.open.set(key, at)
          }
        } else if (kind === 0xb0) {
          const controller = bytes[p++]
          const value = bytes[p++]
          if (controller === SUSTAIN) {
            on.pedal = value >= 64
            if (!on.pedal) {
              for (const [key, sustained] of on.held) on.notes.push({ start: sustained, end: at, key })
              on.held.clear()
            }
          }
        } else if (kind === 0xc0) {
          if (bytes[p++] === HARP_PROGRAM) on.harp = true
        } else if (kind === 0xd0) {
          p += 1
        } else {
          p += 2
        }
      }
    }

    // Channel 10 is percussion: its "notes" are drums
    // Notes never released, and a pedal never let up, last to the end of the track
    for (const found of channels.values()) {
      for (const sounding of [found.open, found.held]) {
        for (const [key, began] of sounding) found.notes.push({ start: began, end: tick / division, key })
      }
    }
    const pitched = [...channels.entries()].filter(([number, found]) => number !== 9 && found.notes.length > 0)
    for (const [number, found] of pitched) {
      // A track set to the harp sound is called a harp, whatever it was named
      const label = !found.harp ? name || `Track ${tracks.length + 1}` : /harp/i.test(name) ? name : name ? `${name} (harp)` : 'Harp'
      tracks.push({
        name: pitched.length > 1 ? `${label} (channel ${number + 1})` : label,
        harp: found.harp,
        notes: found.notes
      })
    }
    return closed
  }

  if (tracks.length === 0) {
    throw new ScoreReadError(cutShort ? 'This MIDI file stops before its first note: it seems to have been cut short. Export it again.' : 'No notes were found in this file.')
  }
  const warnings: string[] = []
  if (cutShort) {
    warnings.push('This MIDI file stops in the middle of a track: its end seems to be missing, so the music may go on further than what is shown here. What is in the file has been read. Export it again if you can.')
  }

  // ---- Bars, from the time signatures (4/4 where the file gives none)
  tempos.sort((a, b) => a.at - b.at)
  signatures.sort((a, b) => a.at - b.at)
  keys.sort((a, b) => a.at - b.at)
  let last = 0
  for (const track of tracks) for (const note of track.notes) if (note.end > last) last = note.end
  const bars: ScoreBar[] = []
  let at = 0
  let next = 0
  let length = 4
  let beat = 1
  do {
    while (next < signatures.length && signatures[next].at <= at + 1e-6) {
      const { beats, beatType } = signatures[next++]
      length = (beats * 4) / beatType
      // In compound time (6/8, 9/8, 12/8) the beat is the dotted note
      beat = beatType === 8 && beats % 3 === 0 && beats > 3 ? 1.5 : 4 / beatType
    }
    if (!(length > 0) || bars.length >= MOST_BARS) {
      throw new ScoreReadError(`This MIDI file runs to more than ${MOST_BARS.toLocaleString('en-GB')} bars, which no piece of music does. It is probably damaged, or has a stray note a very long way after the end: export it again.`)
    }
    bars.push({ number: String(bars.length + 1), start: at, length, beat })
    at += length
  } while (at < last - 1e-6)

  const tempoAssumed = tempos.length === 0
  if (tempoAssumed) tempos.push({ at: 0, bpm: DEFAULT_TEMPO })
  const timing = { tempos }

  /** A part from one track, or from two taken as the upper and lower staves of one instrument. */
  const build = (name: string, staves: Track[]): ScorePart => {
    const raw = staves
      .flatMap((track, staff) => track.notes.map(note => ({ ...note, staff: staves.length > 1 ? staff + 1 : undefined })))
      .sort((a, b) => a.start - b.start || a.key - b.key)
    const struck = raw.map(note => secondsAt(timing, note.start))
    const notes: ScoreNote[] = []
    let bar = 0
    let key = 0
    let i = 0
    while (i < raw.length) {
      // Notes each struck close on the one before
      let j = i + 1
      while (j < raw.length && struck[j] - struck[j - 1] < TOGETHER_SECONDS) j++
      // A chord played by hand is never quite together: read it as one. Spread
      // wider it is a roll or a run, and only notes struck at the same instant go together
      const within = struck[j - 1] - struck[i] <= CHORD_SPREAD_SECONDS ? Infinity : SAME_INSTANT_SECONDS
      let first = i
      for (let n = i; n < j; n++) {
        if (struck[n] - struck[first] >= within) first = n
        const chord = raw[first].start
        // The bar is the one the note would be written in: one played a moment before the barline belongs after it
        const nearest = Math.round(chord / SNAP) * SNAP
        while (bar + 1 < bars.length && bars[bar + 1].start <= nearest + 1e-6) bar++
        while (key + 1 < keys.length && keys[key + 1].at <= nearest + 1e-6) key++
        const note = raw[n]
        notes.push({
          start: chord,
          duration: Math.max(0, note.end - chord),
          midi: note.key,
          ...assumedSpelling(note.key, keys[key] && keys[key].at <= nearest + 1e-6 ? keys[key] : undefined),
          spellingAssumed: true,
          staff: note.staff,
          bar
        })
      }
      i = j
    }
    notes.sort((a, b) => a.start - b.start || a.midi - b.midi)
    return { name, index: 0, twoStaves: staves.length > 1, staves: staves.length, bars, notes, tempos, tempoAssumed, snap: SNAP }
  }

  // A harp is often two tracks, one for each hand. The pedals serve both, so
  // such a pair is offered first as one part, with the tracks as its staves.
  const built: ScorePart[] = []
  tracks.forEach((track, index) => {
    const next = tracks[index + 1]
    const hands = next ? [handOf(track.name), handOf(next.name)] : []
    const twins = next && track.name === next.name && (track.harp || next.harp || /harp|harfe|arpa/i.test(track.name))
    if (next && hands[0] && hands[1] && hands[0] !== hands[1]) {
      built.push(build(`${track.name} + ${next.name}`, hands[0] === 'right' ? [track, next] : [next, track]))
    } else if (next && twins) {
      built.push(build(`${track.name} (both staves)`, [track, next]))
    }
    built.push(build(track.name, [track]))
  })

  // A part of absurd length is not checked: it would take minutes, and is no piece of music.
  // If the file has others they are still offered, and the composer is told what was left out
  const tooLong = built.map(tooLongToCheck)
  const parts = built.filter((_, index) => tooLong[index] === null)
  const reasons = tooLong.filter((reason): reason is string => reason !== null)
  if (parts.length === 0) throw new ScoreReadError(`This file cannot be checked. ${reasons[0]}`)
  for (const reason of reasons) warnings.push(`${reason} It has been left out.`)
  parts.forEach((part, index) => {
    part.index = index
  })

  return { title: '', parts, format: 'midi', ...(warnings.length > 0 ? { warnings } : {}) }
}

/** Which hand a track is named for, if it is. */
function handOf(name: string): 'right' | 'left' | null {
  if (/(^|[^a-z])(rh|r\.h\.?|right|upper)([^a-z]|$)/i.test(name)) return 'right'
  if (/(^|[^a-z])(lh|l\.h\.?|left|lower)([^a-z]|$)/i.test(name)) return 'left'
  return null
}
