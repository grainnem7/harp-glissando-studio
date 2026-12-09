import { DragEvent, Fragment, ReactNode, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '@fontsource-variable/geist/wght.css'
import '@fontsource/source-serif-4/latin-300.css'
import '@fontsource/source-serif-4/latin-400-italic.css'
import '../styles/theme.css'
import './studio.css'
import { ThemeProvider, useTheme } from '../theme/ThemeProvider'
import PedalGlyph from '../components/PedalGlyph'
import { SettingStaff } from '../components/Staff'
import PrintChart from '../components/PrintChart'
import ScorePanel, { LoadedScore, SuggestedSheet } from '../components/ScorePanel'
import { MarkedPartView } from '../components/markedView'
import { useAudioEngine, soundingNote } from '../hooks/useAudioEngine'
import { useUndoable } from '../hooks/useUndoable'
import { useKeySignature } from '../hooks/useKeySignature'
import { copyDiagramImage, copyText, downloadDiagramSvg, downloadText } from '../export/pedalDiagram'
import {
  ALL_NATURAL, Accidental, LEFT_FOOT, LETTERS, Letter, PedalChange, RIGHT_FOOT, Setting,
  nameSetting, noteName, pedalChanges, settingToText, settingsEqual
} from '../theory/harp'
import { DEFAULT_TUNING, OpenTuning, availableKeys, keySignature, leverAccidental, leverChanges, matchTuning, tuningsEqual } from '../theory/levers'
import { nameLeverSetting } from '../theory/leverPicture'
import {
  LeverStep, NO_LEVERS, PedalStep, Piece, PieceSummary, StepTiming, deletePiece, emptyPiece, initialWorkspace, listPieces, loadPiece, newId, saveWorkspace
} from '../state/piece'
import { calculateLeverHarpPitch, generateHarpStrings, generateLeverHarpStrings } from '../utils/musicTheory'
import { HarpMode } from '../types'
import PedalChart from './PedalChart'
import LeverChart from './LeverChart'
import PedalControl from './PedalControl'
import LeverEditor from './LeverEditor'
import Ribbon from './Ribbon'
import Guide from './Guide'
import Menu from './Menu'
import KeySetup, { Needed } from './KeySetup'
import Sheet from './Sheet'
import { readNotes, respelt } from './notes'
import {
  KEYS, PLAIN, carryLevers, carryPedals, feetText, isMark, join, leverMoves as movesOfLevers, missingNotes, pedalMoves, placeName, retuneNearest,
  settle, some, strayNotes, tidyLabel, timingClause, verdictOf, words
} from './logic'

const ScoreViewer = lazy(() => import('../components/ScoreViewer'))
const ScoreReport = lazy(() => import('./ScoreReport'))

const HARP_KEY = 'harp-lab-harp'
const SIDE_KEY = 'harp-lab-chart-at-side'
const OPEN_KEY = 'harp-lab-open'
const LIBRARY_KEY = 'harp-lab.library.v2'

/** Pitch names by semitone, as the sample player reads them. */
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const SIGN: Record<Accidental, string> = { flat: '♭', natural: '♮', sharp: '♯' }
/** On a pedal harp every note can be flat, natural or sharp. */
const THREE = Object.fromEntries(LETTERS.map(letter => [letter, ['flat', 'natural', 'sharp']])) as Record<Letter, Accidental[]>

const kept = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* not kept */
  }
}

/** A piece always has somewhere to start: one setting for each harp. */
function withStarts(piece: Piece, pedals: Setting = ALL_NATURAL, levers: boolean[] = NO_LEVERS): Piece {
  return {
    ...piece,
    pedalSteps: piece.pedalSteps.length > 0 ? piece.pedalSteps : [{ id: newId(), label: '', pedals: { ...pedals }, notes: [] }],
    leverSteps: piece.leverSteps.length > 0 ? piece.leverSteps : [{ id: newId(), label: '', levers: [...levers] }]
  }
}

/** Something has been done to a piece: it has a title, a second setting, or a first one that is not as a new piece has it. */
function begun(piece: Piece): boolean {
  const [pedal, lever] = [piece.pedalSteps[0], piece.leverSteps[0]]
  return piece.title.trim() !== ''
    || piece.pedalSteps.length > 1 || piece.leverSteps.length > 1
    || (pedal !== undefined && (!settingsEqual(pedal.pedals, ALL_NATURAL) || pedal.notes.length > 0 || pedal.label !== ''))
    || (lever !== undefined && (lever.levers.some(Boolean) || lever.label !== '' || typeof lever.key === 'number'))
    || !tuningsEqual(piece.leverTuning, DEFAULT_TUNING.open)
}

/** Typing in a field has an undo of its own. */
const isWriting = (target: EventTarget | null): boolean =>
  (target instanceof HTMLInputElement && target.type !== 'checkbox') || target instanceof HTMLTextAreaElement

interface Toast {
  text: string
  /** Something to do about it: take it back, most often. */
  act?: { label: string; run: () => void }
  /** It stays until it is dismissed: it says something that cannot be seen on the page. */
  sticky?: boolean
}

/** Where a setting is, for a sentence: a rehearsal mark in its box, anything else as it is written. */
const Place = ({ label, index }: { label: string; index: number }) =>
  (isMark(label) ? <span className="s-boxed">{label.trim()}</span> : <>{placeName(label, index)}</>)

function Workspace() {
  const { theme, toggle: toggleTheme } = useTheme()
  const first = useRef<Piece | null>(null)
  const { state: piece, set: setPiece, undo: undoPiece, redo: redoPiece, reset, canUndo, canRedo } = useUndoable<Piece>(() => {
    const start = initialWorkspace()
    const made = withStarts(start.piece, start.pedals, start.levers)
    first.current = made
    return made
  })
  const [harp, setHarpState] = useState<HarpMode>(() => (kept(HARP_KEY) === 'lever' ? 'lever' : 'pedal'))
  const [atSide, setAtSideState] = useState(() => kept(SIDE_KEY) !== '0')
  // The setting that was open is open again on coming back
  const [open, setOpen] = useState<{ pedal: string; lever: string }>(() => {
    const [p, l] = (kept(OPEN_KEY) ?? '').split(',').map(Number)
    return {
      pedal: (piece.pedalSteps[p] ?? piece.pedalSteps[0]).id,
      lever: (piece.leverSteps[l] ?? piece.leverSteps[0]).id
    }
  })
  const [view, setView] = useState<'chart' | 'score'>('chart')
  /** The harp a score is checked for: its own matter, so that looking at a part for the other harp does not turn the piece over. */
  const [scoreHarp, setScoreHarp] = useState<HarpMode>(harp)
  const [loadedScore, setLoadedScore] = useState<LoadedScore | null>(null)
  const [dropped, setDropped] = useState<File | null>(null)
  const [marked, setMarked] = useState<MarkedPartView | null>(null)
  /** The sheet of suggested pedalling, or of suggested lever changes, while it is being read or printed. */
  const [sheet, setSheet] = useState<SuggestedSheet | null>(null)
  const [guide, setGuide] = useState(false)
  const [keySig, setKeySig] = useKeySignature()
  const [sounding, setSounding] = useState<number[]>([])
  const [considered, setConsidered] = useState<Setting | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  /** Counted up to open the sheet at its notes field. */
  const [askNotes, setAskNotes] = useState(0)
  /** The harp in hand: the piece's, or while a score is being checked, the one it is checked for. */
  const active = view === 'score' ? scoreHarp : harp
  const audio = useAudioEngine(active === 'pedal' ? 'concert' : 'celtic')
  const label = useRef<HTMLInputElement>(null)

  const setHarp = (next: HarpMode) => {
    setHarpState(next)
    keep(HARP_KEY, next)
  }
  const setAtSide = (next: boolean) => {
    setAtSideState(next)
    keep(SIDE_KEY, next ? '1' : '0')
  }

  // ---- A word that something was done, gone after a few seconds, or when the next thing is done
  const toastTimer = useRef<number>()
  const fresh = useRef(false)
  const say = useCallback((text: string, act?: Toast['act'], sticky = false) => {
    window.clearTimeout(toastTimer.current)
    fresh.current = true
    setToast({ text, act, sticky })
    if (!sticky) toastTimer.current = window.setTimeout(() => setToast(null), act ? 8000 : 2800)
  }, [])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  const undo = useCallback(() => {
    undoPiece()
    setToast(null)
  }, [undoPiece])
  const redo = useCallback(() => {
    redoPiece()
    setToast(null)
  }, [redoPiece])
  const takeBack = { label: 'Undo', run: undo }

  // ---- The piece is kept as it is worked on: every change to it, a change taken back as much as any other
  const pedalSteps = piece.pedalSteps
  const leverSteps = piece.leverSteps
  const pedalIndex = Math.max(0, pedalSteps.findIndex(step => step.id === open.pedal))
  const leverIndex = Math.max(0, leverSteps.findIndex(step => step.id === open.lever))
  const pedalStep = pedalSteps[pedalIndex]
  const leverStep = leverSteps[leverIndex]
  const touched = useRef(false)
  useEffect(() => {
    if (piece !== first.current) touched.current = true
    if (!touched.current) return
    // A new piece nothing has been done to is not worth keeping
    saveWorkspace({ piece: begun(piece) ? piece : { ...piece, pedalSteps: [], leverSteps: [] }, pedals: pedalStep.pedals, levers: leverStep.levers })
  }, [piece, pedalStep, leverStep])
  // What was said about one change does not outlast the next
  useEffect(() => {
    if (!fresh.current) setToast(now => (now?.sticky ? now : null))
  }, [piece])
  useEffect(() => {
    fresh.current = false
  }, [toast, piece])
  useEffect(() => keep(OPEN_KEY, `${pedalIndex},${leverIndex}`), [pedalIndex, leverIndex])
  useEffect(() => {
    document.title = piece.title.trim() ? `${piece.title.trim()} · Harp Lab` : 'Harp Lab'
  }, [piece.title])

  // ---- A page brought back by the Back button, or left behind by work in another tab, shows what was saved last
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload()
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === LIBRARY_KEY) window.location.reload()
    }
    window.addEventListener('pageshow', onShow)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('pageshow', onShow)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // ---- The check of a score, and a marked part, are places the Back button leaves
  useEffect(() => {
    if (history.state?.harpLab) history.replaceState(null, '')
    const onPop = () => {
      const at = history.state?.harpLab
      if (at !== 'marked') setMarked(null)
      setView(at ? 'score' : 'chart')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const showScore = () => {
    setScoreHarp(harp)
    setView('score')
    history.pushState({ harpLab: 'score' }, '')
  }
  const showChart = () => {
    if (history.state?.harpLab === 'score') history.back()
    else setView('chart')
  }
  const showMarked = (part: MarkedPartView) => {
    setMarked(part)
    history.pushState({ harpLab: 'marked' }, '')
  }
  const closeMarked = () => {
    if (history.state?.harpLab === 'marked') history.back()
    else setMarked(null)
  }

  // ---- Undo and redo from the keyboard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || isWriting(e.target) || marked || sheet) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [undo, redo, marked, sheet])

  // ---- Changing the list of settings, the same way for either harp
  const which = harp === 'pedal' ? 'pedalSteps' : 'leverSteps'
  /**
   * Change a list of settings. Whatever the change, what a checked score found about a change holds only while the
   * same pedals or levers move there, and a setting keeps its name only while it is set as it was named
   * (`named`: the one setting being given its name by this change).
   */
  const changeSteps = useCallback(<S extends PedalStep | LeverStep>(list: 'pedalSteps' | 'leverSteps', change: (steps: S[]) => S[], tag?: string, named?: string) => {
    setPiece(current => {
      const before = current[list] as S[]
      const after = change(before)
      if (after === before) return current
      const settled = list === 'pedalSteps'
        ? settle(before as PedalStep[], after as PedalStep[], pedalMoves, (a, b) => a.id === named || settingsEqual(a.pedals, b.pedals))
        : settle(before as LeverStep[], after as LeverStep[], movesOfLevers, (a, b) => a.id === named || a.levers.every((up, i) => Boolean(up) === Boolean(b.levers[i])))
      return { ...current, [list]: settled }
    }, tag)
  }, [setPiece])
  const select = (id: string) => setOpen(now => ({ ...now, [harp]: id }))

  /** A new setting, at the end or after the one named. It starts as the one before it stands. */
  const add = (after?: string) => {
    const id = newId()
    changeSteps<PedalStep | LeverStep>(which, steps => {
      const found = after ? steps.findIndex(step => step.id === after) : -1
      const at = found >= 0 ? found : steps.length - 1
      const from = steps[at]
      const made: PedalStep | LeverStep = 'pedals' in from
        ? { id, label: '', pedals: { ...from.pedals }, notes: [], name: from.name }
        : { id, label: '', levers: [...from.levers], key: from.key, name: from.name }
      return [...steps.slice(0, at + 1), made, ...steps.slice(at + 1)]
    })
    select(id)
  }
  const remove = (id: string) => {
    const steps = piece[which]
    if (steps.length <= 1) return
    const at = steps.findIndex(step => step.id === id)
    const next = steps[at + 1] ?? steps[at - 1]
    changeSteps(which, list => list.filter(step => step.id !== id))
    if (open[harp] === id && next) select(next.id)
    say(`${placeName(steps[at].label, at)} removed.`, takeBack)
  }

  const move = (id: string, by: -1 | 1) => {
    changeSteps(which, steps => {
      const at = steps.findIndex(step => step.id === id)
      const to = at + by
      if (at < 0 || to < 0 || to >= steps.length) return steps
      const list = [...steps]
      ;[list[at], list[to]] = [list[to], list[at]]
      return list
    })
  }

  /** Say how far a change went on into the settings after it, and where it was stopped. */
  const carried = (reached: number, stopped: { label: string; index: number; why: string } | null) => {
    const went = reached > 0 ? `Also changed in the next ${reached === 1 ? 'setting' : `${words(reached)} settings`}.` : ''
    const held = stopped ? `${placeName(stopped.label, stopped.index)} is left as it was set${stopped.why}.` : ''
    if (went || held) say([went, held].filter(Boolean).join(' '), takeBack)
  }

  // ---- Pedal harp: the setting that is open
  const changePedalStep = (values: Partial<PedalStep>, tag?: string) =>
    changeSteps<PedalStep>('pedalSteps', steps => steps.map(step => (step.id === pedalStep.id ? { ...step, ...values } : step)), tag)
  /**
   * Set the pedals here. A pedal stays where it is put, so later settings that had left it alone follow, as far as
   * one that was set for something of its own: a key or scale by name, or notes it would lose.
   * `asked`: the setting comes from the sheet, with the notes it was asked for (or none) and its name (or none).
   */
  const setPedals = (to: Setting, tag?: string, asked?: { needed: Needed | null; name?: string }) => {
    if (settingsEqual(to, pedalStep.pedals) && !asked) return
    const here: Partial<PedalStep> = asked
      ? { notes: asked.needed?.notes ?? [], spelled: asked.needed?.spelled || undefined, gliss: asked.needed?.gliss || undefined, name: asked.name }
      : {}
    const fixed = (step: PedalStep, i: number, next: Setting) =>
      (Boolean(step.name) && step.name !== pedalSteps[i - 1]?.name)
      || missingNotes(next, step.notes).length > missingNotes(step.pedals, step.notes).length
      || (Boolean(step.gliss) && strayNotes(next, step.notes).length > strayNotes(step.pedals, step.notes).length)
    const { steps, reached, stopped } = carryPedals(pedalSteps.map(step => (step.id === pedalStep.id ? { ...step, ...here } : step)), pedalIndex, to, fixed)
    changeSteps<PedalStep>('pedalSteps', () => steps, tag, asked?.name ? pedalStep.id : undefined)
    const at = stopped === null ? null : pedalSteps[stopped]
    carried(reached, at && stopped !== null ? { label: at.label, index: stopped, why: at.name ? `: ${at.name}` : ', for its notes' } : null)
  }
  const lacking = missingNotes(pedalStep.pedals, pedalStep.notes)
  const stray = pedalStep.gliss && pedalStep.notes.length > 0 && lacking.length === 0 ? strayNotes(pedalStep.pedals, pedalStep.notes) : []
  const setPedal = (letter: Letter, to: Accidental) => setPedals({ ...pedalStep.pedals, [letter]: to }, `pedal-${pedalStep.id}-${letter}`)
  const before = pedalIndex > 0 ? pedalSteps[pedalIndex - 1].pedals : null
  const changes = before ? pedalChanges(before, pedalStep.pedals) : []
  const keyOf = KEYS.find(key => settingsEqual(keySignature(key.fifths), pedalStep.pedals))
  // The notes of a passage as the composer wrote them: the setting is named from those, not from the strings that give them
  const writtenAs = useMemo(() => readNotes(pedalStep.spelled ?? '').names, [pedalStep.spelled])
  const called = pedalStep.name
    ?? (keyOf ? `${keyOf.major} major · ${keyOf.minor} minor` : nameSetting(pedalStep.pedals, pc => writtenAs.get(pc)))
  const spelledHere = pedalStep.spelled?.trim() || pedalStep.notes.map(pc => PLAIN[pc]).join(' ')
  const playedAs = pedalStep.spelled?.trim() ? respelt(pedalStep.notes, writtenAs, pedalStep.pedals) : []

  const copyDiagram = async () => {
    try {
      say((await copyDiagramImage(pedalStep.pedals)) === 'copied' ? 'Diagram copied. Paste it into your score.' : 'Diagram saved as a picture.')
    } catch {
      say('The diagram could not be copied.')
    }
  }
  const copyLetters = async () => {
    say((await copyText(settingToText(pedalStep.pedals))) ? `Copied: ${settingToText(pedalStep.pedals)}` : 'The text could not be copied.')
  }
  const copyChanges = async () => {
    const text = changes.map(change => noteName(change.letter, change.to, true)).join(' ')
    say((await copyText(text)) ? `Copied: ${text}` : 'The text could not be copied.')
  }

  // ---- Lever harp
  const tuning = piece.leverTuning
  const strings = useMemo(() => generateLeverHarpStrings(tuning), [tuning])
  const leverStrings = useMemo(() => strings.map((string, i) => ({ ...string, leverEngaged: Boolean(leverStep.levers[i]) })), [strings, leverStep])
  const changeLeverStep = (values: Partial<LeverStep>, tag?: string) =>
    changeSteps<LeverStep>('leverSteps', steps => steps.map(step => (step.id === leverStep.id ? { ...step, ...values } : step)), tag)
  /**
   * Set the levers here, with the key if one was chosen, and its name if it was chosen by name. Later settings that
   * had left a lever alone follow, as far as one that was given a key of its own.
   */
  const setLevers = (to: boolean[], key?: number, name?: string) => {
    const [was, wasCalled] = [leverStep.key, leverStep.name]
    const chosen = key ?? was
    const fixed = (step: LeverStep, i: number) =>
      (Boolean(step.name) && step.name !== leverSteps[i - 1]?.name) || (typeof step.key === 'number' && step.key !== leverSteps[i - 1]?.key)
    const { steps, reached, stopped } = carryLevers(
      leverSteps.map(step => (step.id === leverStep.id ? { ...step, key: chosen, name: key === undefined ? step.name : name } : step)),
      leverIndex,
      to,
      fixed
    )
    // The key goes on with the levers, as far as the settings that had the old one
    if (chosen !== was || name !== wasCalled) {
      for (let i = leverIndex + 1; i < steps.length && steps[i].key === was && !fixed(leverSteps[i], i); i++) {
        steps[i] = { ...steps[i], key: chosen, name: key !== undefined && steps[i].name === wasCalled ? name : steps[i].name }
      }
    }
    changeSteps<LeverStep>('leverSteps', () => steps, undefined, key !== undefined && name ? leverStep.id : undefined)
    const at = stopped === null ? null : leverSteps[stopped]
    carried(reached, at && stopped !== null ? { label: at.label, index: stopped, why: at.name ? `: ${at.name}` : ', in its own key' } : null)
  }
  const leverBefore = leverIndex > 0 ? leverSteps[leverIndex - 1].levers : null
  const leverMoves = leverBefore ? leverChanges(strings, leverBefore, leverStep.levers) : null

  const retune = (to: OpenTuning, start?: boolean[]) => {
    if (tuningsEqual(to, tuning)) return
    const reachable = new Set(availableKeys(to).map(key => key.fifths))
    // Notes the new tuning has not got, and where in the piece they are
    const lost = new Map<string, { becomes: string; places: Set<string> }>()
    const steps = leverSteps.map((step, index) => {
      const set = retuneNearest(step.levers, tuning, to)
      step.levers.forEach((up, i) => {
        const letter = LETTERS[i % 7]
        const sounds = leverAccidental(tuning, letter, Boolean(up))
        if (sounds === leverAccidental(to, letter, false) || sounds === leverAccidental(to, letter, true)) return
        const note = noteName(letter, sounds, true)
        const entry = lost.get(note) ?? { becomes: noteName(letter, leverAccidental(to, letter, Boolean(set.levers[i])), true), places: new Set<string>() }
        entry.places.add(placeName(step.label, index))
        lost.set(note, entry)
      })
      return { ...step, levers: set.levers, key: typeof step.key === 'number' && reachable.has(step.key) ? step.key : undefined, name: undefined, timing: undefined }
    })
    // A chart not yet begun takes the levers the part begins with
    if (start && steps.length === 1) steps[0] = { ...steps[0], levers: [...start], key: undefined }
    setPiece(current => ({ ...current, leverTuning: to, leverSteps: steps }))
    if (lost.size > 0) {
      const harpName = matchTuning(to)?.name.replace(' major', '')
      const each = [...lost].map(([note, { becomes, places }]) => {
        const where = [...places]
        return `${note} is now ${becomes} at ${join(where.slice(0, 3))}${where.length > 3 ? ` and ${words(where.length - 3)} more` : ''}`
      })
      say(`A harp tuned ${harpName ? `in ${harpName}` : 'this way'} has no ${join([...lost.keys()]).replace(' and ', ' or ')}. ${each.slice(0, 2).join('; ')}${each.length > 2 ? '; and so on' : ''}.`, takeBack, true)
    }
  }

  // ---- Pieces: each has its own history, so that undoing never reaches into another
  const openPiece = (next: Piece) => {
    const made = withStarts(next)
    touched.current = true
    reset(made)
    setOpen({ pedal: made.pedalSteps[0].id, lever: made.leverSteps[0].id })
    setView('chart')
  }
  const others = listPieces().filter(other => other.id !== piece.id)
  /** How much there is in a piece, by the harp in hand; where that chart is empty, by the other. */
  const sizeOf = (other: PieceSummary) => {
    const [mine, theirs] = harp === 'pedal' ? [other.pedal, other.lever] : [other.lever, other.pedal]
    if (mine > 1) return `${mine} settings`
    return theirs > 1 ? `${theirs} settings, ${harp === 'pedal' ? 'lever' : 'pedal'} harp` : ''
  }
  const deleteThis = () => {
    const gone = piece
    deletePiece(gone.id)
    const next = others[0] ? loadPiece(others[0].id) : null
    openPiece(next ?? { ...emptyPiece(), leverTuning: gone.leverTuning })
    say(`“${gone.title.trim() || 'Untitled piece'}” deleted.`, { label: 'Undo', run: () => openPiece(gone) })
  }

  // ---- Hearing it
  const pedalStrings = useMemo(() => generateHarpStrings('full'), [])
  const ribbonStrings = useMemo(
    () => (active === 'pedal'
      ? pedalStrings.map(string => ({ name: `${string.note}${string.octave}`, letter: string.note }))
      : strings.map(string => ({ name: `${string.baseNote[0]}${string.octave}`, letter: string.baseNote[0] }))),
    [active, pedalStrings, strings]
  )
  /** Pluck a string as the harp is set here, or as it would be set another way. */
  const pluckAs = useCallback((index: number, swept: boolean, pedals: Setting, levers: boolean[]) => {
    const style = swept ? 'gliss' : 'pluck'
    if (active === 'pedal') {
      const string = pedalStrings[index]
      if (string) audio.playString(`${string.note}${string.octave}`, soundingNote(string.note, string.octave, pedals), style)
    } else {
      const string = strings[index]
      if (string) audio.playString(`string-${index}`, `${calculateLeverHarpPitch({ ...string, leverEngaged: Boolean(levers[index]) }).note}${string.octave}`, style)
    }
  }, [active, pedalStrings, strings, audio])
  const pluck = useCallback((index: number, swept: boolean) => pluckAs(index, swept, pedalStep.pedals, leverStep.levers), [pluckAs, pedalStep, leverStep])

  const timers = useRef<number[]>([])
  const stopPlaying = () => {
    timers.current.forEach(timer => window.clearTimeout(timer))
    timers.current = []
  }
  useEffect(() => stopPlaying, [])
  /** Play a run of strings, one after another. */
  const run = (from: number, to: number, apart: number, swept: boolean, pedals = pedalStep.pedals, levers = leverStep.levers) => {
    stopPlaying()
    audio.dampAll()
    for (let i = from, n = 0; i <= to; i++, n++) {
      timers.current.push(window.setTimeout(() => {
        pluckAs(i, swept, pedals, levers)
        setSounding([i])
      }, n * apart))
    }
  }
  const middleC = ribbonStrings.findIndex(string => string.name === 'C4')
  const top = ribbonStrings.length - 1
  const playScale = (pedals?: Setting, levers?: boolean[]) => (active === 'lever'
    ? run(0, top, 120, false, pedals, levers)
    : run(middleC, Math.min(top, middleC + 7), 210, false, pedals, levers))
  const playGliss = () => run(Math.max(0, middleC - 7), Math.min(top, middleC + 16), 42, true)

  // ---- A score that has been checked, made into a chart: a piece of its own, so that nothing is written over
  const chartFromScore = (title: string, steps: { pedal?: PedalStep[]; lever?: LeverStep[] }) => {
    const had = piece
    const fresh = !begun(had)
    const base = fresh ? { ...had, title: had.title || title } : { ...emptyPiece(), leverTuning: had.leverTuning, title }
    // The first setting of a chart is its start, whatever the score called the place
    const unnamed = <S extends { label: string }>(list?: S[]) => list?.map((step, i) => (i === 0 && /^start$/i.test(step.label.trim()) ? { ...step, label: '' } : step))
    const made = { ...base, pedalSteps: unnamed(steps.pedal) ?? base.pedalSteps, leverSteps: unnamed(steps.lever) ?? base.leverSteps }
    if (history.state?.harpLab) history.replaceState(null, '')
    openPiece(made)
    setHarp(steps.pedal ? 'pedal' : 'lever')
    if (fresh) say('The chart is made from the score.')
    else {
      say(`A new piece, “${title || 'Untitled piece'}”, with the chart from the score. The one you had is kept: see the menu by the title.`, {
        label: 'Undo',
        run: () => {
          deletePiece(made.id)
          openPiece(had)
        }
      })
    }
  }
  const timed = <S extends object>(step: S, timing?: StepTiming): S => (timing ? { ...step, timing } : step)
  // A part named for the other harp is worth a word before its findings are believed
  const partName = loadedScore?.score.parts[loadedScore.part]?.name ?? ''
  const otherHarp: HarpMode | null = scoreHarp === 'pedal' && /lever|celtic|cl[aà]rsach|folk harp|irish harp/i.test(partName)
    ? 'lever'
    : scoreHarp === 'lever' && /pedal|concert/i.test(partName) ? 'pedal' : null
  // A score dropped anywhere on the page is checked
  const onDrop = (e: DragEvent) => {
    const file = e.dataTransfer.files[0]
    if (!file) return
    e.preventDefault()
    setDropped(file)
    if (view !== 'score') showScore()
  }

  /** The heading of the page: which setting this is, and beside it, small, where in the piece (which need not be said). */
  const typedFrom = useRef('')
  const heading = (steps: Array<PedalStep | LeverStep>, index: number, change: (text: string) => void) => (
    <>
      <h1 className="s-which">{index === 0 ? 'Start' : `Setting ${index + 1}`}</h1>
      <span className="s-of">{steps.length > 1 ? `of ${steps.length}` : ''}</span>
      <label className="s-where">
        <span>at</span>
        <span className="s-place" data-value={steps[index].label || 'bar or mark'}>
          <input
            ref={label}
            size={1}
            value={steps[index].label}
            placeholder="bar or mark"
            aria-label="Where in the piece, if you want to say: a bar number or rehearsal mark"
            title="Where in the piece this is, if you want to say: a bar number or a rehearsal mark"
            onChange={e => change(e.target.value.slice(0, 60))}
            onFocus={e => {
              // What is there is replaced by what is typed, and Escape puts it back
              typedFrom.current = e.target.value
              e.target.select()
            }}
            onBlur={e => {
              const tidy = tidyLabel(e.target.value)
              if (tidy !== e.target.value) change(tidy)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                change(typedFrom.current)
                const field = e.currentTarget
                window.setTimeout(() => field.blur(), 0)
              }
            }}
          />
        </span>
      </label>
    </>
  )

  /** Setting 4 of 8, and the way to the ones on either side of it. */
  const stepper = (steps: Array<PedalStep | LeverStep>, index: number) => steps.length > 1 && (
    <div className="s-step">
      <button disabled={index === 0} onClick={() => select(steps[index - 1].id)} aria-label="The setting before" title="The setting before">
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M6.5 2l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {index > 0 && <span><Place label={steps[index - 1].label} index={index - 1} /></span>}
      </button>
      <button disabled={index === steps.length - 1} onClick={() => select(steps[index + 1].id)} aria-label="The setting after" title="The setting after">
        {index < steps.length - 1 && <span><Place label={steps[index + 1].label} index={index + 1} /></span>}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  )

  /** What one foot has to move, in order: "D ♮ → ♭, then C ♮ → ♯". */
  const lane = (foot: string, moves: PedalChange[]) => moves.length > 0 && (
    <span className="s-lane">
      {foot}
      {moves.map((change, i) => (
        <Fragment key={change.letter}>
          {i > 0 && <em>then</em>}
          <b>{change.letter}<i>{SIGN[change.from]} →</i>{SIGN[change.to]}</b>
        </Fragment>
      ))}
    </span>
  )
  /** What a change asks of the player, with what a checked score found about the time for it. */
  const remark = (text: string, tone: string, timing?: StepTiming): ReactNode => {
    const time = timingClause(timing)
    const shade = time?.tone ?? tone
    return (text || time) && (
      <>
        {shade && <i className={`s-pip ${shade === 'is-bad' ? 'is-bad' : ''}`} />}
        {[text, time?.text].filter(Boolean).join('; ')}
      </>
    )
  }
  const verdict = verdictOf(changes)
  const flips = leverMoves?.flips ?? 0
  // The key the harp is in, and the single strings set apart from it
  const [startKey, startApart] = nameLeverSetting(leverStrings, tuning, leverStep.key).split(', but ')

  const play = (
    <svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true"><path d="M1 1l7 4-7 4z" fill="currentColor" /></svg>
  )
  const back = (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M6.5 2l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  )
  const themeSwitch = (
    <button className="s-icon" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Light look' : 'Dark look'} title={theme === 'dark' ? 'Light look' : 'Dark look'}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" /></svg>
    </button>
  )

  return (
    <div
      className={`studio ${atSide ? 'is-side' : ''} ${harp === 'lever' ? 'is-lever' : ''} ${view === 'score' ? 'is-score' : ''} ${sheet ? 'is-sheet' : ''}`}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={onDrop}
    >
      <header className="s-top">
        <span className="s-mark" aria-hidden="true"><i /><i /><i /></span>
        <span className="s-brand">Harp Lab</span>
        <span className="s-sep" />
        {view === 'score' ? (
          <>
            {/* The check of a score is not about the piece that is open: its title, its harp and its chart are put by */}
            <button className="s-btn" onClick={showChart}>{back}Back to the chart</button>
            <span className="s-space" />
            <div className="s-top-tools">
              <button className="s-btn" aria-expanded={guide} onClick={() => setGuide(shown => !shown)}>Guide</button>
            </div>
            <span className="s-sep" />
            <div className="s-top-tools">{themeSwitch}</div>
          </>
        ) : (
          <>
            <span className="s-title-box" data-value={piece.title || 'Untitled piece'}>
              <input
                className="s-title"
                size={1}
                value={piece.title}
                placeholder="Untitled piece"
                aria-label="Title of the piece"
                onChange={e => setPiece(current => ({ ...current, title: e.target.value.slice(0, 120) }), 'title')}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </span>
            <Menu
              className="s-pieces"
              label="Pieces"
              items={[
                { text: 'New piece', onPick: () => openPiece({ ...emptyPiece(), leverTuning: piece.leverTuning }) },
                { text: piece.title.trim() || 'Untitled piece', on: true, rule: true, onPick: () => undefined },
                ...others.map(other => ({
                  text: other.title.trim() || 'Untitled piece',
                  note: sizeOf(other),
                  onPick: () => {
                    const found = loadPiece(other.id)
                    if (found) openPiece(found)
                  }
                })),
                { text: 'Delete this piece', bad: true, rule: true, disabled: !begun(piece) && others.length === 0, onPick: deleteThis }
              ]}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Menu>
            <div className="s-seg" role="group" aria-label="Which harp">
              <button aria-pressed={harp === 'pedal'} onClick={() => setHarp('pedal')}>Pedal harp</button>
              <button aria-pressed={harp === 'lever'} onClick={() => setHarp('lever')}>Lever harp</button>
            </div>
            <span className="s-space" />
            <div className="s-top-tools">
              <button className="s-btn" onClick={showScore} title="Check a part you have written against what the harp can do, and take away a marked copy">Check a score</button>
              <button className="s-btn" onClick={() => window.print()} title="Print the chart, or save it as a PDF">Print</button>
              <button className="s-btn" aria-expanded={guide} onClick={() => setGuide(shown => !shown)}>Guide</button>
            </div>
            <span className="s-sep" />
            <div className="s-top-tools">
              <button className="s-icon s-side-switch" aria-pressed={atSide} onClick={() => setAtSide(!atSide)} aria-label={atSide ? 'Put the chart along the top' : 'Put the chart down the side'} title={atSide ? 'Put the chart along the top' : 'Put the chart down the side'}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  {atSide ? <line x1="6" y1="2.75" x2="6" y2="13.25" stroke="currentColor" strokeWidth="1.5" /> : <line x1="1.75" y1="6.5" x2="14.25" y2="6.5" stroke="currentColor" strokeWidth="1.5" />}
                </svg>
              </button>
              <button className="s-icon" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3 2.5 6l3 3M2.8 6H10a3.5 3.5 0 0 1 0 7H6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button className="s-icon" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Y)">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 3l3 3-3 3M13.2 6H6a3.5 3.5 0 0 0 0 7h4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              {themeSwitch}
            </div>
          </>
        )}
      </header>

      {view === 'score' ? (
        <main className="s-stage s-score">
          <div className="s-score-head">
            <h2>Check a score for</h2>
            <div className="s-seg" role="group" aria-label="Which harp the score is for">
              <button aria-pressed={scoreHarp === 'pedal'} onClick={() => setScoreHarp('pedal')}>Pedal harp</button>
              <button aria-pressed={scoreHarp === 'lever'} onClick={() => setScoreHarp('lever')}>Lever harp</button>
            </div>
          </div>
          {otherHarp && (
            <p className="s-note" role="status">
              This part is called “{partName}”, and it is being checked for a {scoreHarp} harp.
              <button className="s-btn is-line" onClick={() => setScoreHarp(otherHarp)}>Check it for a {otherHarp} harp</button>
            </p>
          )}
          <ScorePanel
            mode={scoreHarp}
            loaded={loadedScore}
            onLoaded={setLoadedScore}
            chartSteps={0}
            onUseAsChart={(title, steps) => chartFromScore(title, {
              pedal: steps.map(step => timed<PedalStep>({ id: newId(), label: step.label, pedals: { ...step.pedals }, notes: [] }, step.timing))
            })}
            onTry={setting => playScale(setting)}
            tuning={tuning}
            onUseAsLeverChart={(title, steps) => chartFromScore(title, {
              lever: steps.map(step => timed<LeverStep>({ id: newId(), label: step.label, levers: [...step.levers] }, step.timing))
            })}
            onTryLevers={levers => playScale(undefined, levers)}
            onTuningChange={retune}
            onSound={notes => {
              for (const { string, midi } of notes) {
                // Strings are counted up from C0, seven to the octave; the lever harp's first is C2
                const id = scoreHarp === 'pedal' ? `${LETTERS[string % 7]}${Math.floor(string / 7)}` : `string-${string - 14}`
                audio.playString(id, `${PITCH_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`, 'part')
              }
            }}
            onPlaySetting={() => undefined}
            onPlayLevers={() => undefined}
            onDamp={audio.dampAll}
            onView={showMarked}
            dropped={dropped}
            onDroppedTaken={() => setDropped(null)}
            report={given => <Suspense fallback={null}><ScoreReport {...given} /></Suspense>}
            onSheet={setSheet}
            hearOnly
          />
        </main>
      ) : (
        <>
          {harp === 'pedal' ? (
            <PedalChart steps={pedalSteps} selected={pedalStep.id} onSelect={select} onAdd={add} onRemove={remove} onMove={move} side={atSide} />
          ) : (
            <LeverChart steps={leverSteps} strings={strings} tuning={tuning} selected={leverStep.id} keySignature={keySig} onSelect={select} onAdd={add} onRemove={remove} onMove={move} side={atSide} />
          )}

          {harp === 'pedal' ? (
            <main className="s-stage">
              <div className="s-head">
                {heading(pedalSteps, pedalIndex, text => changePedalStep({ label: text }, 'label'))}
                {stepper(pedalSteps, pedalIndex)}
              </div>

              <div className="s-move" role="status">
                <div className="s-lanes">
                  {pedalIndex > 0 && <span className="s-cap">From <Place label={pedalSteps[pedalIndex - 1].label} index={pedalIndex - 1} /></span>}
                  {before === null ? (
                    <span className="s-lane"><b>{called ?? settingToText(pedalStep.pedals)}</b></span>
                  ) : changes.length === 0 ? (
                    <span className="s-lane">Nothing has changed yet. Change a note below, or a pedal.</span>
                  ) : (
                    <>
                      {lane('Left foot', changes.filter(change => LEFT_FOOT.includes(change.letter)))}
                      {lane('Right foot', changes.filter(change => RIGHT_FOOT.includes(change.letter)))}
                    </>
                  )}
                </div>
                <span className="s-verdict">{remark(verdict.text, verdict.tone, changes.length > 0 ? pedalStep.timing : undefined)}</span>
              </div>

              <div className="s-cols">
                <section className="s-notes">
                  <div className="s-blockcap">
                    <span className="s-cap">Notes</span>
                    {before !== null && called && <b className="s-called">{called}</b>}
                    <KeySetup
                      label="Key, scale or notes"
                      current={pedalStep.pedals}
                      from={before ?? pedalStep.pedals}
                      cost={setting => {
                        const moves = pedalChanges(before ?? pedalStep.pedals, setting)
                        return moves.length === 0 ? 'no pedals to move' : `${some(moves.length, 'pedal')} to move: ${feetText(moves).text}`
                      }}
                      onUse={(setting, _written, needed, name) => setPedals(setting, undefined, { needed, name })}
                      onConsider={setConsidered}
                      askNotes={askNotes}
                    />
                    <span className="s-tip">
                      <span className="s-tip-point">Point at a note to change it</span>
                      <span className="s-tip-touch">Choose a sign under a note</span>
                      , or <button className="s-link" onClick={() => setAskNotes(count => count + 1)}>type the notes a passage needs</button>.
                    </span>
                  </div>
                  <div className="s-staff">
                    <SettingStaff
                      setting={pedalStep.pedals}
                      accent={changes.map(change => change.letter)}
                      choices={THREE}
                      onChoose={setPedal}
                    />
                  </div>
                  {/* Room is kept for this line, so that the page does not move when it comes and goes */}
                  <div className="s-needed-room">
                    {pedalStep.notes.length > 0 && (
                      <p className={`s-needed ${lacking.length > 0 || stray.length > 0 ? 'is-bad' : ''}`}>
                        {pedalStep.gliss ? 'Glissando on' : 'Notes needed here:'} <b>{spelledHere}</b>
                        {playedAs.length > 0 && lacking.length === 0 ? ` (${playedAs.join(', ').replace(/ as /g, ' played as ')})` : ''}
                        {lacking.length > 0 ? `. The harp no longer has ${join(lacking.map(pc => writtenAs.get(pc) ?? PLAIN[pc]))} here.` : ''}
                        {stray.length > 0 ? `. ${join(stray.map(letter => noteName(letter, pedalStep.pedals[letter], true)))} would sound in it.` : ''}
                        <button className="s-btn" onClick={() => changePedalStep({ notes: [], spelled: undefined, gliss: undefined })} title="Stop keeping an eye on these notes">Clear</button>
                      </p>
                    )}
                  </div>
                </section>

                <section className="s-feet">
                  <div className="s-blockcap">
                    <span className="s-cap">Pedals</span>
                  </div>
                  <PedalControl setting={pedalStep.pedals} onChange={setPedal} before={before} ghost={considered} />
                </section>
              </div>

              <div className="s-part">
                <span className="s-cap">In the part</span>
                <PedalGlyph setting={pedalStep.pedals} unit={11} highlight={changes.map(change => change.letter)} />
                <span className="s-part-text">
                  {LEFT_FOOT.map(letter => noteName(letter, pedalStep.pedals[letter], true)).join(' ')}
                  <i>|</i>
                  {RIGHT_FOOT.map(letter => noteName(letter, pedalStep.pedals[letter], true)).join(' ')}
                </span>
                <Menu
                  className="s-btn is-line"
                  label="Copy this setting, to put in your score"
                  items={[
                    { text: 'Copy the diagram', onPick: copyDiagram },
                    { text: 'Copy the letters', note: settingToText(pedalStep.pedals), onPick: copyLetters },
                    ...(changes.length > 0 ? [{ text: 'Copy only the changes', note: changes.map(change => noteName(change.letter, change.to, true)).join(' '), onPick: copyChanges }] : []),
                    { text: 'Save the diagram (SVG)', rule: true, onPick: () => downloadDiagramSvg(pedalStep.pedals) }
                  ]}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M8.5 1.5h-5a2 2 0 0 0-2 2v5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
                  Copy
                </Menu>
              </div>
            </main>
          ) : (
            <main className="s-stage">
              <div className="s-head">
                {heading(leverSteps, leverIndex, text => changeLeverStep({ label: text }, 'label'))}
                {stepper(leverSteps, leverIndex)}
              </div>

              <div className="s-move" role="status">
                <div className="s-lanes">
                  {leverIndex > 0 && <span className="s-cap">From <Place label={leverSteps[leverIndex - 1].label} index={leverIndex - 1} /></span>}
                  {leverMoves === null ? (
                    <span className="s-lane"><b>{leverStep.name ?? startKey}</b></span>
                  ) : flips === 0 ? (
                    <span className="s-lane">Nothing has changed yet. Change a note below, or a lever.</span>
                  ) : (
                    <span className="s-lane">
                      Left hand
                      {leverMoves.changes.map(change => (
                        <b key={`${change.letter}${change.direction}${change.octaves.join()}`}>
                          {change.allOctaves ? `every ${change.letter}` : change.octaves.map(octave => `${change.letter}${octave}`).join(' ')}
                          <i>{change.direction === 'up' ? '↑' : '↓'}</i>
                        </b>
                      ))}
                    </span>
                  )}
                </div>
                <span className="s-verdict">
                  {leverMoves === null
                    ? (leverStep.name || !startApart ? '' : `with ${join(startApart.split(', '))}`)
                    : flips > 0 && (leverStep.timing && leverStep.timing.verdict !== 'fine'
                      ? remark(some(flips, 'lever'), '', leverStep.timing)
                      : remark(
                        flips === 1 ? 'one lever: easy in a rest' : flips === 2 ? 'two levers, one at a time' : `${some(flips, 'lever')}, one at a time: give the left hand time`,
                        flips > 2 ? (leverMoves.difficulty === 'hard' ? 'is-bad' : 'is-warn') : ''
                      ))}
                </span>
              </div>

              <LeverEditor
                key={leverStep.id}
                strings={strings}
                tuning={tuning}
                levers={leverStep.levers}
                chosenKey={leverStep.key}
                name={leverStep.name}
                before={leverBefore}
                keySignature={keySig}
                onKeySignature={setKeySig}
                onLevers={setLevers}
                onPluck={(index, levers) => pluckAs(index, false, pedalStep.pedals, levers)}
                onRetune={retune}
              />

            </main>
          )}

          <footer className="s-dock">
            <div className="s-plays">
              <button className="s-play" onClick={() => playScale()} title={harp === 'lever' ? 'Hear every string of the harp as it is set here, from the bottom' : 'Hear one octave of the harp as it is set here'}>{play}{harp === 'lever' ? 'Every string' : 'Scale'}</button>
              <button className="s-play" onClick={playGliss} title="Hear a glissando across the harp as it is set here">{play}Glissando</button>
            </div>
            <Ribbon strings={ribbonStrings} onPluck={pluck} sounding={sounding} />
          </footer>
        </>
      )}

      {guide && <Guide harp={active} onClose={() => setGuide(false)} />}

      {marked && (
        <Suspense fallback={null}>
          <ScoreViewer
            view={marked}
            partCount={(marked.xml.match(/<part id=/g) ?? []).length}
            onClose={closeMarked}
            onDownload={() => downloadText(marked.xml, marked.fileName)}
          />
        </Suspense>
      )}

      {sheet && <Sheet sheet={sheet} onClose={() => setSheet(null)} />}

      {toast && (
        <div className={`s-toast ${toast.sticky ? 'is-sticky' : ''}`} role="status">
          <span>{toast.text}</span>
          {toast.act && (
            <button
              onClick={() => {
                const { run } = toast.act!
                setToast(null)
                run()
              }}
            >
              {toast.act.label}
            </button>
          )}
          {toast.sticky && (
            <button className="s-toast-x" aria-label="Dismiss" title="Dismiss" onClick={() => setToast(null)}>
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
      )}

      <PrintChart piece={piece} mode={harp} leverStrings={leverStrings} />
    </div>
  )
}

/** The chart-centred workspace. */
function Studio() {
  return (
    <ThemeProvider>
      <Workspace />
    </ThemeProvider>
  )
}

export default Studio
