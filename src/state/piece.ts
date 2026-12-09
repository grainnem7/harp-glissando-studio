import { ALL_NATURAL, LETTERS, Setting, settingCode, settingFromCode } from '../theory/harp'
import { DEFAULT_TUNING, OpenTuning, tuningWithFlats } from '../theory/levers'
import { LEVER_HARP_STRING_COUNT } from '../utils/musicTheory'

/**
 * What the composer is working on: pieces, each with a pedal chart and/or a
 * lever chart, kept in the browser's local storage. A piece is small enough
 * to share as a link.
 */

/** What a checked score found about the change into a step: whether there is time for it at the written tempo. */
export interface StepTiming {
  verdict: 'fine' | 'tight' | 'impossible'
  /** The least time any of the changes has, in seconds; null when there is all the time in the world. */
  seconds: number | null
}

export interface PedalStep {
  id: string
  /** Where in the piece: a bar number, rehearsal mark, "Start"... */
  label: string
  pedals: Setting
  /** Pitch classes the passage uses, if the composer has listed them. */
  notes: number[]
  /** The notes are for a glissando: the harp must sound them and no others. */
  gliss?: boolean
  /** The notes as the composer wrote them ("F# A C Eb"), so that their spelling is kept. */
  spelled?: string
  /** What the composer chose when setting the harp here ("G minor"), kept for as long as the pedals are as it left them. */
  name?: string
  /** Set when the step came from a checked score. */
  timing?: StepTiming
}

export interface LeverStep {
  id: string
  label: string
  /** Lever up (true) or down for each of the harp's strings, lowest first. */
  levers: boolean[]
  /** The key chosen for this setting, in fifths (-3 is three flats). Strings that differ from it are written singly. */
  key?: number
  /** What the composer chose when setting the key ("G minor"), kept while that is still the key. */
  name?: string
  /** Set when the step came from a checked score. */
  timing?: StepTiming
}

export interface Piece {
  id: string
  title: string
  pedalSteps: PedalStep[]
  /** How the lever harp is tuned with all levers down. */
  leverTuning: OpenTuning
  leverSteps: LeverStep[]
}

/** Everything saved between visits. */
export interface Workspace {
  /** The piece being worked on. */
  piece: Piece
  /** The pedal harp as it is set now. */
  pedals: Setting
  /** The lever harp as it is set now. */
  levers: boolean[]
}

export interface PieceSummary {
  id: string
  title: string
  steps: number
  /** Settings in the pedal chart, and in the lever chart. */
  pedal: number
  lever: number
}

const LIBRARY_KEY = 'harp-lab.library.v2'
const LEGACY_KEY = 'harp-lab.piece.v1'
const SHARE_PARAM = 'piece'

export const newId = (): string => Math.random().toString(36).slice(2, 10)

export const NO_LEVERS: boolean[] = Array.from({ length: LEVER_HARP_STRING_COUNT }, () => false)

export const emptyPiece = (): Piece => ({
  id: newId(),
  title: '',
  pedalSteps: [],
  leverTuning: DEFAULT_TUNING.open,
  leverSteps: []
})

export const hasContent = (piece: Piece): boolean =>
  piece.title.trim() !== '' || piece.pedalSteps.length > 0 || piece.leverSteps.length > 0

// --- Compact form, used for both storage and share links ---------------------

interface PackedPiece {
  i?: string
  t: string
  /** [label, pedal code, notes as a 12-bit mask (a thirteenth bit says they are for a glissando), the notes as written, the name chosen, what a checked score found] */
  p: Array<[string, string, number?, string?, string?, string?]>
  /** Letters tuned flat, e.g. "BEA". */
  f: string
  /** [label, levers, the key chosen in fifths, the name chosen, what a checked score found] */
  l: Array<[string, string, (number | null)?, string?, string?]>
}

interface PackedLibrary {
  current: string
  pieces: PackedPiece[]
  pedals?: string
  levers?: string
}

const packLevers = (levers: boolean[]): string =>
  Array.from({ length: LEVER_HARP_STRING_COUNT }, (_, i) => (levers[i] ? '1' : '0')).join('')

const unpackLevers = (bits: string): boolean[] =>
  Array.from({ length: LEVER_HARP_STRING_COUNT }, (_, i) => bits[i] === '1')

const GLISS_BIT = 1 << 12

const notesToMask = (notes: number[]): number => notes.reduce((mask, pc) => mask | (1 << pc), 0)

const maskToNotes = (mask: number): number[] =>
  Array.from({ length: 12 }, (_, pc) => pc).filter(pc => mask & (1 << pc))

/** What a checked score found, in a word: "t0.36" is tight with 0.36 s, "i" impossible with no time given. */
const packTiming = (timing?: StepTiming): string =>
  !timing || timing.verdict === 'fine' ? '' : `${timing.verdict[0]}${timing.seconds === null ? '' : Number(timing.seconds.toFixed(2))}`

const unpackTiming = (text: unknown): StepTiming | undefined => {
  const found = typeof text === 'string' ? /^([ti])(\d{1,4}(?:\.\d{1,2})?)?$/.exec(text) : null
  if (!found) return undefined
  return { verdict: found[1] === 't' ? 'tight' : 'impossible', seconds: found[2] === undefined ? null : Number(found[2]) }
}

function pack(piece: Piece): PackedPiece {
  return {
    i: piece.id,
    t: piece.title,
    p: piece.pedalSteps.map(step => {
      const notes = step.notes.length === 0 ? 0 : notesToMask(step.notes) | (step.gliss ? GLISS_BIT : 0)
      // Only as much of the entry as is needed: most settings are a label and the pedals
      const timing = packTiming(step.timing)
      if (timing) return [step.label, settingCode(step.pedals), notes, step.spelled ?? '', step.name ?? '', timing]
      if (step.name) return [step.label, settingCode(step.pedals), notes, step.spelled ?? '', step.name]
      if (notes && step.spelled) return [step.label, settingCode(step.pedals), notes, step.spelled]
      if (notes) return [step.label, settingCode(step.pedals), notes]
      return [step.label, settingCode(step.pedals)]
    }),
    f: LETTERS.filter(letter => piece.leverTuning[letter] === 'flat').join(''),
    l: piece.leverSteps.map(step => {
      const timing = packTiming(step.timing)
      if (timing) return [step.label, packLevers(step.levers), typeof step.key === 'number' ? step.key : null, step.name ?? '', timing]
      if (step.name) return [step.label, packLevers(step.levers), typeof step.key === 'number' ? step.key : null, step.name]
      if (typeof step.key === 'number') return [step.label, packLevers(step.levers), step.key]
      return [step.label, packLevers(step.levers)]
    })
  }
}

/** Rebuild a piece from untrusted data (storage or a link); anything malformed is dropped. */
function unpack(value: unknown): Piece | null {
  if (typeof value !== 'object' || value === null) return null
  const packed = value as Partial<PackedPiece>
  const piece = emptyPiece()

  if (typeof packed.i === 'string' && /^[a-z0-9]{4,16}$/.test(packed.i)) piece.id = packed.i
  if (typeof packed.t === 'string') piece.title = packed.t.slice(0, 120)
  if (typeof packed.f === 'string') {
    piece.leverTuning = tuningWithFlats(LETTERS.filter(letter => packed.f!.includes(letter)))
  }
  if (Array.isArray(packed.p)) {
    for (const entry of packed.p) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') continue
      const pedals = settingFromCode(entry[1])
      if (!pedals) continue
      const packedNotes = typeof entry[2] === 'number' && Number.isInteger(entry[2]) ? entry[2] : 0
      const notes = maskToNotes(packedNotes & 0xfff)
      const step: PedalStep = { id: newId(), label: entry[0].slice(0, 60), pedals, notes }
      if (notes.length > 0 && packedNotes & GLISS_BIT) step.gliss = true
      if (notes.length > 0 && typeof entry[3] === 'string' && entry[3]) step.spelled = entry[3].slice(0, 120)
      if (typeof entry[4] === 'string' && entry[4]) step.name = entry[4].slice(0, 80)
      const timing = unpackTiming(entry[5])
      if (timing) step.timing = timing
      piece.pedalSteps.push(step)
    }
  }
  if (Array.isArray(packed.l)) {
    for (const entry of packed.l) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') continue
      if (!/^[01]+$/.test(entry[1])) continue
      const step: LeverStep = { id: newId(), label: entry[0].slice(0, 60), levers: unpackLevers(entry[1]) }
      if (typeof entry[2] === 'number' && Number.isInteger(entry[2]) && entry[2] >= -7 && entry[2] <= 7) step.key = entry[2]
      if (typeof entry[3] === 'string' && entry[3]) step.name = entry[3].slice(0, 80)
      const timing = unpackTiming(entry[4])
      if (timing) step.timing = timing
      piece.leverSteps.push(step)
    }
  }
  return piece
}

const toBase64Url = (text: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const fromBase64Url = (encoded: string): string => {
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(binary, ch => ch.charCodeAt(0)))
}

/** A shared piece carries no id: whoever opens it gets their own copy. */
export const encodePiece = (piece: Piece): string => {
  const { i: _id, ...shared } = pack(piece)
  return toBase64Url(JSON.stringify(shared))
}

export function decodePiece(encoded: string): Piece | null {
  try {
    return unpack(JSON.parse(fromBase64Url(encoded)))
  } catch {
    return null
  }
}

/** A link that opens this piece's charts in Harp Lab. */
export function shareLink(piece: Piece): string {
  const url = new URL(window.location.href)
  url.hash = `${SHARE_PARAM}=${encodePiece(piece)}`
  return url.toString()
}

// --- Storage ------------------------------------------------------------------

function readLibrary(): { pieces: Piece[]; current: string; pedals: Setting; levers: boolean[] } {
  const empty = { pieces: [] as Piece[], current: '', pedals: ALL_NATURAL, levers: NO_LEVERS }
  try {
    const raw = localStorage.getItem(LIBRARY_KEY)
    if (raw) {
      const stored = JSON.parse(raw) as Partial<PackedLibrary>
      const pieces = (Array.isArray(stored.pieces) ? stored.pieces : [])
        .map(unpack)
        .filter((piece): piece is Piece => piece !== null)
      return {
        pieces,
        current: typeof stored.current === 'string' ? stored.current : '',
        pedals: (typeof stored.pedals === 'string' && settingFromCode(stored.pedals)) || ALL_NATURAL,
        levers: typeof stored.levers === 'string' && /^[01]+$/.test(stored.levers) ? unpackLevers(stored.levers) : NO_LEVERS
      }
    }
    // A chart saved by an earlier version of Harp Lab
    const legacy = localStorage.getItem(LEGACY_KEY)
    const piece = legacy ? unpack(JSON.parse(legacy)) : null
    if (piece) return { ...empty, pieces: [piece], current: piece.id }
  } catch {
    /* unreadable storage: start fresh */
  }
  return empty
}

/** Save the workspace, keeping the other pieces in the library as they are. */
export function saveWorkspace(workspace: Workspace): void {
  try {
    const others = readLibrary().pieces.filter(piece => piece.id !== workspace.piece.id)
    // An untouched new piece is not worth keeping
    const pieces = hasContent(workspace.piece) ? [workspace.piece, ...others] : others
    const library: PackedLibrary = {
      current: workspace.piece.id,
      pieces: pieces.map(pack),
      pedals: settingCode(workspace.pedals),
      levers: packLevers(workspace.levers)
    }
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(library))
  } catch {
    /* storage unavailable: the work lasts for this visit only */
  }
}

/** The pieces saved in this browser, most recently used first. */
export function listPieces(): PieceSummary[] {
  return readLibrary().pieces.map(piece => ({
    id: piece.id,
    title: piece.title,
    steps: piece.pedalSteps.length + piece.leverSteps.length,
    pedal: piece.pedalSteps.length,
    lever: piece.leverSteps.length
  }))
}

export const loadPiece = (id: string): Piece | null =>
  readLibrary().pieces.find(piece => piece.id === id) ?? null

export function deletePiece(id: string): void {
  try {
    const library = readLibrary()
    localStorage.setItem(LIBRARY_KEY, JSON.stringify({
      current: library.current,
      pieces: library.pieces.filter(piece => piece.id !== id).map(pack),
      pedals: settingCode(library.pedals),
      levers: packLevers(library.levers)
    } satisfies PackedLibrary))
  } catch {
    /* nothing to do */
  }
}

/** The piece a share link carries; `damaged` when the address has one that cannot be read. */
function loadShared(): { piece: Piece | null; damaged: boolean } {
  const match = window.location.hash.match(new RegExp(`${SHARE_PARAM}=([^&]*)`))
  if (!match) return { piece: null, damaged: false }
  const piece = /^[A-Za-z0-9_-]+$/.test(match[1]) ? decodePiece(match[1]) : null
  return { piece, damaged: piece === null }
}

let startingWorkspace: Workspace | undefined
let startedFromLink = false
let linkDamaged = false

/** True when this page was opened from a share link that could not be read (cut short in an email, say). */
export function arrivedByDamagedLink(): boolean {
  initialWorkspace()
  return linkDamaged
}

/** True when this page was opened from a share link: the chart it carries is then what the visitor came to see. */
export function arrivedByLink(): boolean {
  initialWorkspace()
  return startedFromLink
}

/**
 * Where to start: a piece arriving in a share link (added to the library as a
 * new piece, so nothing already saved is lost), otherwise the piece that was
 * open last time. Worked out once per page load because it tidies the address
 * bar.
 */
export function initialWorkspace(): Workspace {
  if (startingWorkspace) return startingWorkspace

  const library = readLibrary()
  const link = loadShared()
  linkDamaged = link.damaged
  if (link.piece || link.damaged) history.replaceState(null, '', window.location.pathname + window.location.search)
  // A link opened a second time brings the piece already kept here, not another copy of it
  const shared = link.piece && (library.pieces.find(kept => encodePiece(kept) === encodePiece(link.piece!)) ?? link.piece)
  if (shared) startedFromLink = true

  const piece = shared
    ?? library.pieces.find(p => p.id === library.current)
    ?? library.pieces[0]
    ?? emptyPiece()

  startingWorkspace = { piece, pedals: library.pedals, levers: library.levers }
  return startingWorkspace
}
