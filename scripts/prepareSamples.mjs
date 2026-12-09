#!/usr/bin/env node
// Builds the harp samples in public/audio/harp/ from the original recordings.
//
// Sources (download and unpack them yourself, they are not kept in this repo):
//   Pedal harp:  VCSL "Concert Harp" (CC0)
//                https://github.com/sgossner/VCSL  ->  Chordophones/Composite Chordophones/Concert Harp
//   Lever harp:  Etherealwinds Harp II: Community Edition (CC BY 4.0, Versilian Studios)
//                https://versilian-studios.com/etherealwinds-harp/  ->  SFZ + raw samples
//
// Usage:
//   node scripts/prepareSamples.mjs --concert <dir with KSHarp_*.wav> --lever <dir with EWHarp_Normal_*.wav>
//
// Needs ffmpeg on the PATH, or its location in the FFMPEG environment variable.
//
// Each recording is trimmed to the start of the pluck, shortened with a fade
// (bass strings ring for 20+ seconds), levelled, and encoded as MP3.

import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FFMPEG = process.env.FFMPEG || 'ffmpeg'
const SAMPLE_RATE = 44100
const CHANNELS = 2
const OUT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio', 'harp')

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const toMidi = (name, octave) => NOTE_NAMES.indexOf(name) + (octave + 1) * 12
const fromMidi = midi => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
// "#" is awkward in URLs, so D#4 is stored as Ds4.mp3
const fileName = midi => `${fromMidi(midi).replace('#', 's')}.mp3`

/** How much of each note to keep: low strings ring longer. */
function maxSeconds(midi) {
  if (midi < 48) return 9
  if (midi < 60) return 7
  if (midi < 72) return 6
  if (midi < 84) return 4.5
  return 3
}

function decode(path) {
  const result = spawnSync(FFMPEG, [
    '-v', 'error', '-i', path,
    '-f', 'f32le', '-ac', String(CHANNELS), '-ar', String(SAMPLE_RATE), '-'
  ], { maxBuffer: 1 << 30 })
  if (result.status !== 0) throw new Error(`ffmpeg could not read ${path}: ${result.stderr}`)
  const bytes = result.stdout
  return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
}

function encode(samples, outPath) {
  mkdirSync(dirname(outPath), { recursive: true })
  const result = spawnSync(FFMPEG, [
    '-v', 'error', '-y',
    '-f', 'f32le', '-ac', String(CHANNELS), '-ar', String(SAMPLE_RATE), '-i', '-',
    '-codec:a', 'libmp3lame', '-q:a', '5', outPath
  ], { input: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), maxBuffer: 1 << 30 })
  if (result.status !== 0) throw new Error(`ffmpeg could not write ${outPath}: ${result.stderr}`)
}

/** Trim to the pluck, shorten with a fade, and normalise the peak. */
function process_(interleaved, midi) {
  const frames = Math.floor(interleaved.length / CHANNELS)
  let peak = 0
  for (let i = 0; i < interleaved.length; i++) peak = Math.max(peak, Math.abs(interleaved[i]))
  if (peak === 0) throw new Error('silent recording')

  // Start: first frame louder than -30 dB below the peak, backed off 3 ms
  const threshold = peak * 0.03
  let onset = 0
  for (let f = 0; f < frames; f++) {
    if (Math.abs(interleaved[f * CHANNELS]) > threshold || Math.abs(interleaved[f * CHANNELS + 1]) > threshold) {
      onset = f
      break
    }
  }
  const start = Math.max(0, onset - Math.round(SAMPLE_RATE * 0.003))
  const available = frames - start
  const keep = Math.min(available, Math.round(maxSeconds(midi) * SAMPLE_RATE))
  const truncated = keep < available

  const out = new Float32Array(keep * CHANNELS)
  const gain = 0.7 / peak // peak at about -3 dBFS
  const fadeIn = Math.round(SAMPLE_RATE * 0.001)
  // A long fade where the natural decay was cut short, otherwise just a click guard
  const fadeOut = truncated ? Math.round(keep * 0.35) : Math.min(keep, Math.round(SAMPLE_RATE * 0.05))

  for (let f = 0; f < keep; f++) {
    let envelope = 1
    if (f < fadeIn) envelope = f / fadeIn
    const fromEnd = keep - 1 - f
    if (fromEnd < fadeOut) {
      const t = fromEnd / fadeOut
      envelope *= t * t // squared: sounds like a natural decay
    }
    for (let c = 0; c < CHANNELS; c++) {
      out[f * CHANNELS + c] = interleaved[(start + f) * CHANNELS + c] * gain * envelope
    }
  }
  return out
}

function build(harp, layer, entries) {
  let count = 0
  for (const { midi, path } of entries) {
    const out = join(OUT_ROOT, harp, layer, fileName(midi))
    encode(process_(decode(path), midi), out)
    count++
  }
  console.log(`${harp}/${layer}: ${count} notes`)
  return entries.map(e => fromMidi(e.midi))
}

function concertEntries(dir) {
  // KSHarp_<note><octave>_<dynamic><take>.wav, e.g. KSHarp_C3_mf3.wav. Dynamics: f, and one of mf/mp/p.
  const loud = new Map()
  const soft = new Map()
  for (const file of readdirSync(dir)) {
    const match = file.match(/^KSHarp_([A-G]#?)(\d)_(f|mf|mp|p)\d\.wav$/)
    if (!match) continue
    const midi = toMidi(match[1], Number(match[2]))
    ;(match[3] === 'f' ? loud : soft).set(midi, join(dir, file))
  }
  // A note with no soft recording uses its loud one for both layers
  for (const [midi, path] of loud) if (!soft.has(midi)) soft.set(midi, path)
  const list = map => [...map].sort((a, b) => a[0] - b[0]).map(([midi, path]) => ({ midi, path }))
  return { soft: list(soft), loud: list(loud) }
}

function leverEntries(dir) {
  // EWHarp_Normal_<note><octave>_v<2|3>_RR<1|2>.wav. The file octave is one below
  // scientific pitch (file "A3" is A4 = 440 Hz). Every third semitone is enough.
  const soft = []
  const loud = []
  for (let midi = 36; midi <= 91; midi += 3) {
    const name = `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 2}`
    const softPath = join(dir, `EWHarp_Normal_${name}_v2_RR1.wav`)
    const loudPath = join(dir, `EWHarp_Normal_${name}_v3_RR1.wav`)
    if (!existsSync(softPath) || !existsSync(loudPath)) throw new Error(`Missing lever harp sample for ${name}`)
    soft.push({ midi, path: softPath })
    loud.push({ midi, path: loudPath })
  }
  return { soft, loud }
}

const args = process.argv.slice(2)
const argValue = flag => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
const concertDir = argValue('--concert')
const leverDir = argValue('--lever')
if (!concertDir || !leverDir) {
  console.error('Usage: node scripts/prepareSamples.mjs --concert <dir> --lever <dir>')
  process.exit(1)
}

const concert = concertEntries(concertDir)
const lever = leverEntries(leverDir)
const manifest = {
  concert: { soft: build('concert', 'soft', concert.soft), loud: build('concert', 'loud', concert.loud) },
  celtic: { soft: build('celtic', 'soft', lever.soft), loud: build('celtic', 'loud', lever.loud) }
}
writeFileSync(join(OUT_ROOT, '..', '..', '..', 'src', 'audio', 'sampleManifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('Wrote src/audio/sampleManifest.json')
