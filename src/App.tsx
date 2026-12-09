import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense, ReactNode } from 'react'
import type Webcam from 'react-webcam'
import './styles/theme.css'
import './App.css'
import { ThemeProvider, useTheme } from './theme/ThemeProvider'
import StringStage, { StageString, StringStageHandle } from './components/StringStage'
import { PedalDeck, PedalConsole } from './components/PedalDeck'
import { LeverDeck, LeverConsole } from './components/LeverDeck'
import { PedalPlan, LeverPlan, PieceActions } from './components/PlanPanel'
import FinderPanel from './components/FinderPanel'
import CheckerPanel from './components/CheckerPanel'
import ScorePanel, { LoadedScore } from './components/ScorePanel'
import { MarkedPartView } from './components/markedView'
import { downloadText } from './export/pedalDiagram'
import GuidePanel from './components/GuidePanel'
import PrintChart from './components/PrintChart'
import RangeSelector from './components/RangeSelector'
import LoadingScreen from './components/LoadingScreen'
import ErrorBoundary from './components/ErrorBoundary'
import { HarpMode, LeverHarpString } from './types'
import { useAudioEngine, soundingNote, PlayStyle } from './hooks/useAudioEngine'
import { useHandDetection } from './hooks/useHandDetection'
import { useCompactControls } from './hooks/useCompactControls'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useUndoable } from './hooks/useUndoable'
import { HarpRange, calculateLeverHarpPitch, generateHarpStrings, generateLeverHarpStrings } from './utils/musicTheory'
import {
  NO_LEVERS,
  Piece,
  Workspace,
  arrivedByDamagedLink,
  arrivedByLink,
  deletePiece,
  emptyPiece,
  initialWorkspace,
  listPieces,
  loadPiece,
  newId,
  saveWorkspace
} from './state/piece'
import {
  ACCIDENTALS,
  Accidental,
  LETTERS,
  Letter,
  PEDAL_ALLOWED,
  Setting,
  nameSetting,
  noteName,
  settingToText
} from './theory/harp'
import {
  OpenTuning,
  currentKey,
  leverAccidental,
  leverAllowed,
  letterLeverState,
  leversForSetting,
  retuneLevers,
  tuningsEqual
} from './theory/levers'

// Webcam hand tracking is experimental and not part of the first release.
// Set VITE_ENABLE_WEBCAM=true (e.g. in .env.local) to work on it.
const WEBCAM_ENABLED = import.meta.env.VITE_ENABLE_WEBCAM === 'true'

// The camera component is only needed in webcam mode
const WebcamCapture = lazy(() => import('./components/WebcamCapture'))

type Tab = 'setting' | 'chart' | 'score' | 'find' | 'check' | 'guide'

const TAB_LABELS: Record<Tab, string> = {
  setting: 'Setting',
  chart: 'Chart',
  score: 'Score',
  find: 'Find',
  check: 'Check',
  guide: 'Guide'
}

const formatNote = (note: string) => note.replace('b', '♭').replace('#', '♯')
const isTyping = (target: EventTarget | null) => (target as HTMLElement | null)?.closest?.('input, select, textarea') != null

// The viewer brings a notation engraver with it: fetched only when a marked part is first looked at
const ScoreViewer = lazy(() => import('./components/ScoreViewer'))

/** Remembers that this browser has opened the app before, so that only a first visit starts on the Guide. */
const SEEN_KEY = 'harp-lab-seen'

/** Pitch names by semitone, as the sample player reads them. */
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function ThemeButton() {
  const { theme, toggle } = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button className="btn btn-ghost btn-icon" onClick={toggle} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
        {theme === 'dark'
          ? <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" />
          : <>
              <circle cx="8" cy="8" r="3" />
              <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" />
            </>}
      </svg>
    </button>
  )
}

function AppContent() {
  // Everything that can be undone: the piece and how both harps are set
  const { state: work, set: setWork, undo, redo, reset, canUndo, canRedo } = useUndoable<Workspace>(initialWorkspace)
  const { piece, pedals, levers } = work

  const [harpMode, setHarpMode] = useState<HarpMode>(() =>
    piece.leverSteps.length > 0 && piece.pedalSteps.length === 0 ? 'lever' : 'pedal'
  )
  const [highlightedPedal, setHighlightedPedal] = useState<Letter | null>(null)
  const [isHoverMode, setIsHoverMode] = useState(false)
  // A chart that arrived in a link is what its visitor came for; otherwise a first visit opens the guide
  const [tab, setTab] = useState<Tab>(() => {
    if (arrivedByLink()) return 'chart'
    try {
      return localStorage.getItem(SEEN_KEY) ? 'setting' : 'guide'
    } catch {
      return 'setting'
    }
  })
  useEffect(() => {
    if (arrivedByLink()) return
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      /* private browsing: the guide simply opens again next time */
    }
  }, [])
  const [sheetOpen, setSheetOpen] = useState(false)
  const [dampSignal, setDampSignal] = useState(0)
  const [isWebcamMode, setIsWebcamMode] = useState(false)
  const [webcamError, setWebcamError] = useState<string | null>(null)
  // A part opened for checking stays open while the composer moves between tabs
  const [loadedScore, setLoadedScore] = useState<LoadedScore | null>(null)
  // A marked part being read as notation. Kept here, above everything that is rebuilt
  // when the layout changes, because printing changes the page's width
  const [markedView, setMarkedView] = useState<MarkedPartView | null>(null)
  const closeMarkedView = useCallback(() => setMarkedView(null), [])
  const [damagedLink, setDamagedLink] = useState(() => arrivedByDamagedLink())
  // A file dragged over the page, and one dropped on it outside the Score tab's own drop area
  const [fileOver, setFileOver] = useState(false)
  const [droppedFile, setDroppedFile] = useState<File | null>(null)
  const takeDroppedFile = useCallback(() => setDroppedFile(null), [])

  // A score dropped anywhere on the page is opened for checking. Without this, a drop that
  // misses the drop area makes the browser leave the app to show the file.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    let depth = 0
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth += 1
      setFileOver(true)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setFileOver(false)
    }
    const onDrop = (e: DragEvent) => {
      depth = 0
      setFileOver(false)
      if (!hasFiles(e)) return
      // The Score tab's own drop area has already taken a file dropped on it
      const taken = e.defaultPrevented
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      if (taken || !file) return
      setMarkedView(null)
      setDroppedFile(file)
      setTab('score')
      setSheetOpen(true)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])
  // While a part plays, its panel stays alive even if the sheet it lives in is closed
  const [scorePlaying, setScorePlaying] = useState(false)

  // Phones and small tablets: the strings fill the screen and everything else
  // lives in a pull-up sheet. Wide screens: the instrument with the tools beside it.
  const isCompact = useCompactControls()
  const isWide = useMediaQuery('(min-width: 1040px)')
  const sideBySide = isWide && !isCompact
  // Hover-to-play only makes sense with a mouse
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)')
  const [range, setRange] = useState<HarpRange>(() => (isCompact ? 'middle' : 'full'))

  // Celtic harp samples for lever mode, concert harp for pedal mode
  const audioEngine = useAudioEngine(harpMode === 'lever' ? 'celtic' : 'concert')
  const { playString, dampAll } = audioEngine

  const webcamRef = useRef<Webcam>(null)
  const {
    fingertips,
    status: handTrackingStatus,
    startDetection: startHandDetection,
    stopDetection: stopHandDetection
  } = useHandDetection(webcamRef)
  const highlightTimerRef = useRef<number>()

  useEffect(() => () => window.clearTimeout(highlightTimerRef.current), [])

  // Save as you go
  useEffect(() => saveWorkspace(work), [work])

  const setPedals = useCallback((next: Setting, tag?: string) => setWork(w => ({ ...w, pedals: next }), tag), [setWork])
  const setLevers = useCallback((next: boolean[], tag?: string) => setWork(w => ({ ...w, levers: next }), tag), [setWork])

  // A part being played back from the Score tab: the pedals and levers move as
  // it goes (all of it one step to undo), and each note sounds on its own string
  const stageRef = useRef<StringStageHandle>(null)
  const playSetting = useCallback((next: Setting) => setWork(w => ({ ...w, pedals: next }), 'playback', true), [setWork])
  const playLevers = useCallback((next: boolean[]) => setWork(w => ({ ...w, levers: next }), 'playback', true), [setWork])
  const soundStrings = useCallback((notes: Array<{ string: number; midi: number }>) => {
    for (const { string, midi } of notes) {
      // Strings are counted up from C0, seven to the octave; the lever harp's first is C2
      const id = harpMode === 'pedal' ? `${LETTERS[string % 7]}${Math.floor(string / 7)}` : `string-${string - 14}`
      playString(id, `${PITCH_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`, 'part')
    }
    stageRef.current?.vibrate(notes.map(({ string }) => ({ letter: LETTERS[string % 7], octave: Math.floor(string / 7) })))
  }, [harpMode, playString])
  const updatePiece = useCallback((change: (piece: Piece) => Piece, tag?: string) =>
    setWork(w => ({ ...w, piece: change(w.piece) }), tag), [setWork])

  const damp = useCallback(() => {
    dampAll()
    setDampSignal(n => n + 1)
  }, [dampAll])

  // ---------------------------------------------------------------- Pedal harp

  const handlePedalChange = useCallback((letter: Letter, accidental: Accidental) => {
    // Dragging a pedal through its notches is one action to undo
    setWork(w => (w.pedals[letter] === accidental ? w : { ...w, pedals: { ...w.pedals, [letter]: accidental } }), `pedal-${letter}`)
    // Briefly highlight the pedal that moved
    setHighlightedPedal(letter)
    window.clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = window.setTimeout(() => setHighlightedPedal(null), 900)
  }, [setWork])

  const pedalStrings = useMemo<StageString[]>(
    () => generateHarpStrings(range).map(string => {
      const letter = string.note as Letter
      return {
        letter,
        octave: string.octave,
        label: noteName(letter, pedals[letter]),
        altered: pedals[letter] !== 'natural'
      }
    }),
    [range, pedals]
  )

  // ---------------------------------------------------------------- Lever harp

  const tuning = piece.leverTuning
  const leverStrings = useMemo<LeverHarpString[]>(
    () => generateLeverHarpStrings(tuning).map((string, i) => ({ ...string, leverEngaged: Boolean(levers[i]) })),
    [tuning, levers]
  )
  const leverStageStrings = useMemo<StageString[]>(
    () => leverStrings.map(string => ({
      letter: string.baseNote[0],
      octave: string.octave,
      label: formatNote(calculateLeverHarpPitch(string).note),
      altered: string.leverEngaged
    })),
    [leverStrings]
  )
  const leverKey = currentKey(leverStrings, tuning)
  // One accidental per letter, for the finder and checker. Where octaves differ, a letter counts as down.
  const leverSetting = useMemo<Setting>(() => {
    const setting = {} as Setting
    LETTERS.forEach(letter => {
      setting[letter] = leverAccidental(tuning, letter, letterLeverState(leverStrings, letter) === 'up')
    })
    return setting
  }, [leverStrings, tuning])
  const leverAllowedNotes = useMemo(() => leverAllowed(tuning), [tuning])

  // Retuning the harp. Lever positions only mean something in the tuning they
  // were set in, so the chart's steps are rewritten to sound the same notes in
  // the new tuning. If the new tuning cannot reach them, the user chooses
  // between keeping the tuning and clearing the lever chart.
  /** Retune the lever harp; `start` gives the levers to show on it (those a part begins with), where there are any to show. */
  const handleTuningChange = (open: OpenTuning, start?: boolean[]) => {
    if (tuningsEqual(open, tuning)) return

    const converted = piece.leverSteps.map(step => retuneLevers(step.levers, tuning, open))
    const convertible = converted.every((pattern): pattern is boolean[] => pattern !== null)
    if (!convertible && !window.confirm(
      'Some steps in your lever chart use notes this tuning cannot reach. Change the tuning and clear the lever chart?'
    )) {
      return
    }

    setWork(w => ({
      ...w,
      // Show the new tuning as it is: every lever down, unless a part has been checked on it and says how it begins
      levers: start ?? NO_LEVERS,
      piece: {
        ...w.piece,
        leverTuning: open,
        leverSteps: convertible ? w.piece.leverSteps.map((step, i) => ({ ...step, levers: converted[i] as boolean[] })) : []
      }
    }))
  }

  const toggleLever = (stringIndex: number) =>
    setLevers(levers.map((up, i) => (i === stringIndex ? !up : up)))

  // ---------------------------------------------------------------- Charts and pieces

  const addPedalStep = (setting: Setting, notes: number[] = []) => {
    updatePiece(p => ({
      ...p,
      pedalSteps: [...p.pedalSteps, { id: newId(), label: p.pedalSteps.length === 0 ? 'Start' : '', pedals: { ...setting }, notes }]
    }))
    setTab('chart')
  }

  const addLeverStep = (pattern: boolean[]) => {
    updatePiece(p => ({
      ...p,
      leverSteps: [...p.leverSteps, { id: newId(), label: p.leverSteps.length === 0 ? 'Start' : '', levers: [...pattern] }]
    }))
    setTab('chart')
  }

  // Opening another piece starts a fresh undo history: the pieces are separate documents
  const pieceActions: PieceActions = {
    list: listPieces,
    open: id => {
      const next = loadPiece(id)
      if (next) reset({ ...work, piece: next })
    },
    create: () => reset({ ...work, piece: emptyPiece() }),
    duplicate: () => reset({
      ...work,
      piece: { ...piece, id: newId(), title: piece.title ? `${piece.title} (copy)` : '' }
    }),
    remove: () => {
      deletePiece(piece.id)
      const next = listPieces().find(p => p.id !== piece.id)
      reset({ ...work, piece: (next && loadPiece(next.id)) || emptyPiece() })
    }
  }

  // ---------------------------------------------------------------- Playing

  // Pedal harp strings sound according to the current pedal positions
  const handlePedalPluck = useCallback((index: number, style: PlayStyle) => {
    const string = pedalStrings[index]
    if (string) playString(`${string.letter}${string.octave}`, soundingNote(string.letter, string.octave, pedals), style)
  }, [playString, pedalStrings, pedals])

  // Lever harp strings already carry their accidental in the note name
  const handleLeverPluck = useCallback((index: number, style: PlayStyle) => {
    const string = leverStrings[index]
    if (string) playString(`string-${index}`, `${calculateLeverHarpPitch(string).note}${string.octave}`, style)
  }, [playString, leverStrings])

  // Keyboard: undo and redo, Escape to damp, and the pedal letters themselves.
  // A letter moves that pedal down a notch (sharper); with Shift, up (flatter).
  // On the lever harp a letter flips that note's levers in every octave.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const key = e.key.toLowerCase()

      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Escape') {
        damp()
        return
      }
      const letter = key.toUpperCase() as Letter
      if (key.length !== 1 || !LETTERS.includes(letter)) return
      e.preventDefault()
      if (harpMode === 'pedal') {
        const next = ACCIDENTALS[ACCIDENTALS.indexOf(pedals[letter]) + (e.shiftKey ? -1 : 1)]
        if (next) handlePedalChange(letter, next)
      } else {
        const up = letterLeverState(leverStrings, letter) !== 'up'
        setLevers(leverStrings.map(s => (s.baseNote[0] === letter ? up : s.leverEngaged)))
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [damp, undo, redo, harpMode, pedals, leverStrings, handlePedalChange, setLevers])

  // Stop pinch-zoom from fighting two-finger playing
  useEffect(() => {
    const preventZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault()
      }
    }

    document.addEventListener('touchstart', preventZoom, { passive: false })
    document.addEventListener('touchmove', preventZoom, { passive: false })

    return () => {
      document.removeEventListener('touchstart', preventZoom)
      document.removeEventListener('touchmove', preventZoom)
    }
  }, [])

  // ---------------------------------------------------------------- Webcam (experimental)

  const setWebcamMode = useCallback((enabled: boolean) => {
    setIsWebcamMode(enabled)
    setWebcamError(null)
    if (enabled) {
      startHandDetection()
    } else {
      stopHandDetection()
    }
  }, [startHandDetection, stopHandDetection])

  // Webcam mode is desktop + pedal harp only: switch it off if the layout or mode changes
  useEffect(() => {
    if (isWebcamMode && (isCompact || harpMode !== 'pedal')) {
      setWebcamMode(false)
    }
  }, [isWebcamMode, isCompact, harpMode, setWebcamMode])

  const isTracking = handTrackingStatus === 'tracking' && !webcamError
  const trackingLabel = webcamError
    ? 'Camera unavailable'
    : handTrackingStatus === 'tracking'
      ? 'Tracking'
      : handTrackingStatus === 'loading'
        ? 'Loading model…'
        : handTrackingStatus === 'error'
          ? 'Tracking failed'
          : 'Inactive'

  // On a small screen the tools cover the harp: when a part starts to play, they get out of the way
  const handlePlayingChange = useCallback((playing: boolean) => {
    setScorePlaying(playing)
    if (playing && isCompact) setSheetOpen(false)
  }, [isCompact])

  // ---------------------------------------------------------------- Layout

  const isPedal = harpMode === 'pedal'
  const tabs: Tab[] = sideBySide ? ['chart', 'score', 'find', 'check', 'guide'] : ['setting', 'chart', 'score', 'find', 'check', 'guide']
  const activeTab: Tab = tabs.includes(tab) ? tab : tabs[0]
  const settingTitle = isPedal
    ? nameSetting(pedals) ?? settingToText(pedals)
    : leverKey ? `${leverKey.major} · ${leverKey.minor}` : 'Custom lever setting'

  const deck = isPedal
    ? <PedalDeck setting={pedals} onChange={handlePedalChange} highlighted={highlightedPedal} />
    : <LeverDeck
        strings={leverStrings}
        tuning={tuning}
        onTuningChange={handleTuningChange}
        onSetLevers={setLevers}
        onToggleString={toggleLever}
      />

  const settingConsole = isPedal
    ? <PedalConsole setting={pedals} onSet={setPedals} onAddToPlan={() => addPedalStep(pedals)} />
    : <LeverConsole strings={leverStrings} tuning={tuning} onSetLevers={setLevers} onAddToPlan={() => addLeverStep(levers)} />

  const applyLeverSetting = (setting: Setting) => setLevers(leversForSetting(leverStrings, tuning, setting))
  const addLeverSetting = (setting: Setting) => addLeverStep(leversForSetting(leverStrings, tuning, setting))

  const stepCount = isPedal ? piece.pedalSteps.length : piece.leverSteps.length

  const panels: Record<Tab, () => ReactNode> = {
    setting: () => <>{deck}{settingConsole}</>,
    chart: () => isPedal
      ? <PedalPlan piece={piece} update={updatePiece} pieces={pieceActions} current={pedals} onLoad={setPedals} />
      : <LeverPlan piece={piece} update={updatePiece} pieces={pieceActions} strings={leverStrings} tuning={tuning} onLoad={setLevers} />,
    score: () => (
      <ScorePanel
        mode={harpMode}
        loaded={loadedScore}
        onLoaded={setLoadedScore}
        chartSteps={stepCount}
        onUseAsChart={(title, steps) => {
          updatePiece(p => ({
            ...p,
            title: p.title || title,
            pedalSteps: steps.map(step => ({ id: newId(), label: step.label, pedals: { ...step.pedals }, notes: [], timing: step.timing }))
          }))
          setTab('chart')
        }}
        onTry={setPedals}
        tuning={tuning}
        onUseAsLeverChart={(title, steps) => {
          updatePiece(p => ({
            ...p,
            title: p.title || title,
            leverSteps: steps.map(step => ({ id: newId(), label: step.label, levers: [...step.levers], timing: step.timing }))
          }))
          setTab('chart')
        }}
        onTryLevers={setLevers}
        onTuningChange={handleTuningChange}
        onSound={soundStrings}
        onPlaySetting={playSetting}
        onPlayLevers={playLevers}
        onDamp={damp}
        onPlayingChange={handlePlayingChange}
        onView={setMarkedView}
        dropped={droppedFile}
        onDroppedTaken={takeDroppedFile}
      />
    ),
    find: () => isPedal
      ? <FinderPanel mode="pedal" allowed={PEDAL_ALLOWED} current={pedals} onApply={setPedals} onAddToPlan={addPedalStep} />
      : <FinderPanel mode="lever" allowed={leverAllowedNotes} current={leverSetting} onApply={applyLeverSetting} onAddToPlan={addLeverSetting} />,
    check: () => isPedal
      ? <CheckerPanel mode="pedal" allowed={PEDAL_ALLOWED} current={pedals} onApply={setPedals} onAddToPlan={addPedalStep} />
      : <CheckerPanel mode="lever" allowed={leverAllowedNotes} current={leverSetting} onApply={applyLeverSetting} onAddToPlan={addLeverSetting} />,
    guide: () => <GuidePanel mode={harpMode} />
  }


  const tools = (
    <div className="tools">
      <div className="tabs" role="tablist" aria-label="Tools">
        {tabs.map(id => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={activeTab === id}
            aria-controls="tool-panel"
            className="tab"
            onClick={() => setTab(id)}
          >
            {TAB_LABELS[id]}
            {id === 'chart' && stepCount > 0 && <span className="tab-count">{stepCount}</span>}
          </button>
        ))}
      </div>
      <div className="tool-panel" id="tool-panel" role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
        {panels[activeTab]()}
      </div>
    </div>
  )

  const stage = (
    <section className="stage on-instrument" aria-label="Strings">
      <div className="stage-bar">
        {isPedal
          ? <RangeSelector currentRange={range} onRangeChange={setRange} compact={!sideBySide} />
          : <span className="label">34 strings · C2 to A6</span>}
        {!isCompact && (
          <span className="stage-hint">
            {isPedal
              ? 'Click a string to pluck it. Drag across the strings for a glissando.'
              : 'Each string has its own lever: up raises that string a semitone. Click a string to pluck it.'}
          </span>
        )}
        <div className="stage-controls">
          {WEBCAM_ENABLED && sideBySide && isPedal && (
            <label className="check" title={webcamError ?? undefined}>
              <input type="checkbox" checked={isWebcamMode} onChange={e => setWebcamMode(e.target.checked)} />
              Webcam{isWebcamMode && <span className={`tracking ${isTracking ? 'is-on' : ''}`} role="status">{trackingLabel}</span>}
            </label>
          )}
          {canHover && (
            <label className="check" title="Play strings by moving the mouse over them, without clicking">
              <input type="checkbox" checked={isHoverMode} onChange={e => setIsHoverMode(e.target.checked)} />
              Play on hover
            </label>
          )}
          <button className="btn btn-sm" onClick={damp} title="Stop all ringing strings (Esc)">Damp</button>
        </div>
      </div>

      <div className={`content-wrapper ${isWebcamMode ? 'webcam-mode' : ''}`}>
        {isWebcamMode && (
          <div className="webcam-background">
            <Suspense fallback={null}>
              <WebcamCapture ref={webcamRef} onError={setWebcamError} />
            </Suspense>
          </div>
        )}

        {isPedal ? (
          <StringStage
            ref={stageRef}
            strings={pedalStrings}
            onPluck={handlePedalPluck}
            ariaLabel="Pedal harp strings. Click a string to pluck it, or drag across the strings for a glissando. With the keyboard, the arrow keys move along the strings."
            hoverMode={isHoverMode && canHover}
            dampSignal={dampSignal}
            fingertips={isWebcamMode ? fingertips : undefined}
          />
        ) : (
          <StringStage
            ref={stageRef}
            strings={leverStageStrings}
            onPluck={handleLeverPluck}
            ariaLabel="Lever harp strings. Click a string to pluck it, drag across for a glissando, or use the lever at the top of a string. With the keyboard, the arrow keys move along the strings."
            hoverMode={isHoverMode && canHover}
            dampSignal={dampSignal}
            levers={levers}
            onToggleLever={toggleLever}
          />
        )}
      </div>
    </section>
  )

  return (
    <>
      <div className={`app ${isCompact ? 'is-compact' : ''} ${sideBySide ? 'is-wide' : 'is-stacked'}`}>
        <LoadingScreen
          isLoading={!audioEngine.isReady}
          samplesReady={audioEngine.samplesReady}
          audioStarted={audioEngine.isAudioStarted}
        />

        <header className="topbar">
          <h1 className="brand">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <g strokeLinecap="round" strokeWidth="1.8" fill="none">
                <line x1="3" y1="2.5" x2="3" y2="17.5" stroke="var(--string-c)" />
                <line x1="7.6" y1="2.5" x2="7.6" y2="15.2" stroke="currentColor" />
                <line x1="12.2" y1="2.5" x2="12.2" y2="12.9" stroke="currentColor" />
                <line x1="16.8" y1="2.5" x2="16.8" y2="10.6" stroke="var(--string-f)" />
              </g>
            </svg>
            Harp Lab
          </h1>
          <div className="segmented" role="group" aria-label="Harp type">
            <button aria-pressed={isPedal} onClick={() => setHarpMode('pedal')}>Pedal<span className="wide-only"> harp</span></button>
            <button aria-pressed={!isPedal} onClick={() => setHarpMode('lever')}>Lever<span className="wide-only"> harp</span></button>
          </div>
          <div className="topbar-end">
            <button className="btn btn-ghost btn-icon" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5.5 3 2.5 6l3 3" />
                <path d="M2.5 6h7a4 4 0 0 1 0 8H6" />
              </svg>
            </button>
            <button className="btn btn-ghost btn-icon" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m10.5 3 3 3-3 3" />
                <path d="M13.5 6h-7a4 4 0 0 0 0 8H10" />
              </svg>
            </button>
            <ThemeButton />
          </div>
        </header>

        {damagedLink && (
          <div className="app-notice" role="alert">
            The link that brought you here is incomplete, so the chart it carried could not be opened. Ask for it again, and copy the whole of it.
            {' '}<button className="btn btn-sm btn-ghost" onClick={() => setDamagedLink(false)}>Dismiss</button>
          </div>
        )}

        {audioEngine.usingFallback && (
          <div className="app-notice" role="status">
            Harp samples could not be loaded, so a simpler synthesized sound is being used. Check your connection and reload to try again.
          </div>
        )}

        {isCompact ? (
          <>
            {stage}
            <div className={`sheet ${sheetOpen ? 'is-open' : ''}`}>
              <button
                className="sheet-handle"
                onClick={() => setSheetOpen(open => !open)}
                aria-expanded={sheetOpen}
                aria-controls="sheet-body"
              >
                <span className="sheet-grip" aria-hidden="true" />
                <span className="sheet-title note-text">{settingTitle}</span>
                <span className="sheet-action">{sheetOpen ? 'Close' : scorePlaying ? 'Playing: open to stop' : isPedal ? 'Pedals & tools' : 'Levers & tools'}</span>
              </button>
              <div className="sheet-body" id="sheet-body" hidden={!sheetOpen}>{(sheetOpen || scorePlaying) && tools}</div>
            </div>
          </>
        ) : sideBySide ? (
          <div className="workbench">
            <main className="instrument">
              {stage}
              {deck}
              {settingConsole}
            </main>
            <aside className="side" aria-label="Tools">{tools}</aside>
          </div>
        ) : (
          <div className="workbench">
            {stage}
            <div className="side">{tools}</div>
          </div>
        )}
      </div>

      <PrintChart piece={piece} mode={harpMode} leverStrings={leverStrings} />

      {fileOver && (
        <div className="drop-veil" aria-hidden="true">
          <p>Drop a MusicXML or MIDI file to check it for {isPedal ? 'pedal harp' : 'lever harp'}</p>
        </div>
      )}

      {markedView && (
        <Suspense fallback={null}>
          <ScoreViewer
            view={markedView}
            partCount={(markedView.xml.match(/<part id=/g) ?? []).length}
            onClose={closeMarkedView}
            onDownload={() => downloadText(markedView.xml, markedView.fileName)}
          />
        </Suspense>
      )}
    </>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </ErrorBoundary>
  )
}

export default App
