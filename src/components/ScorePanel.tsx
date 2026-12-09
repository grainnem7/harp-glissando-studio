import { DragEvent, Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './panels.css'
import PedalGlyph from './PedalGlyph'
import { HarpMode } from '../types'
import { Foot, LETTERS, Setting, noteName, optionsFor, settingToText } from '../theory/harp'
import { Issue, PEDAL_PACES, Pin, PlannedChange, Severity, analysePart } from '../score/analyse'
import { PedalAlternative, PedalWay, leverAlternatives, leverWay, pedalAlternatives, pedalWay } from '../score/alternatives'
import { LEVER_PACES, LeverFlip, analyseLeverPart } from '../score/analyseLever'
import { LEVER_TUNINGS, OpenTuning, matchTuning, tuningsEqual } from '../theory/levers'
import { leversUp } from '../theory/leverPicture'
import { ScoreReadError, parseMusicXml, unzipMusicXml } from '../score/musicxml'
import { parseMidi } from '../score/midi'
import { DEFAULT_MARKING, MarkingOptions, markedLeverPart, markedPart, reportText } from '../score/exportMusicXml'
import { MarkedPartView } from './markedView'
import { SheetRow, leverSheet, pedallingSheet } from '../score/sheet'
import { StepTiming } from '../state/piece'
import { DEFAULT_TEMPO, ParsedScore, ScorePart, describePosition, describeRun, foldRepeatedSteps, inTime, locate, secondsAt } from '../score/types'
import { buildTimeline, playTimeline, stepBefore } from '../score/playback'
import { copyText, downloadText as download } from '../export/pedalDiagram'
import { useFlash } from '../hooks/useFlash'

/** A score the composer has opened, kept while they move between tabs. */
export interface LoadedScore {
  fileName: string
  /** The file as MusicXML text, for writing a marked copy; empty for a MIDI file. */
  xml: string
  score: ParsedScore
  /** Which part is being checked. */
  part: number
  /** Tempo to assume when the file gives none. */
  assumedTempo: number
  pace: string
  /** Pedal the notes as spelled, suggesting no enharmonic respellings. */
  keepSpelling?: boolean
  /** Strings chosen by hand for stretches of this part: the pedalling is planned round them. */
  pins?: Pin[]
}

/** A marked part to be shown as notation. */
interface ScorePanelProps {
  mode: HarpMode
  loaded: LoadedScore | null
  onLoaded: (loaded: LoadedScore | null) => void
  /** How many steps the chart for this harp has now: replacing them is confirmed first. */
  chartSteps: number
  onUseAsChart: (title: string, steps: Array<{ label: string; pedals: Setting; timing?: StepTiming }>) => void
  /** Set the pedal harp to a setting, to hear it. */
  onTry: (setting: Setting) => void
  /** How the lever harp is tuned. */
  tuning: OpenTuning
  onUseAsLeverChart: (title: string, steps: Array<{ label: string; levers: boolean[]; timing?: StepTiming }>) => void
  onTryLevers: (levers: boolean[]) => void
  /** Retune the harp, and set its levers as the part begins on that tuning. */
  onTuningChange: (open: OpenTuning, start?: boolean[]) => void
  /** Pluck strings on the harp: each by its number (counted up from C0, seven to the octave) and the pitch it sounds. */
  onSound: (notes: Array<{ string: number; midi: number }>) => void
  /** Set the pedals or levers while a part is played back (not something to undo step by step). */
  onPlaySetting: (setting: Setting) => void
  onPlayLevers: (levers: boolean[]) => void
  onDamp: () => void
  /** Show a marked part as notation, to read and to print. The viewer lives above the panel so that printing cannot close it. */
  onView: (view: MarkedPartView) => void
  /** Told when playing starts and stops, so that the panel can be kept alive (and got out of the way) while it plays. */
  onPlayingChange?: (playing: boolean) => void
  /** Where there is no harp on the page to set, the settings can only be heard: the buttons then say so. */
  hearOnly?: boolean
  /** A file dropped somewhere else on the page, to be opened here; and the means of saying it has been taken. */
  dropped?: File | null
  onDroppedTaken?: () => void
  /**
   * Show the sheet of suggested pedalling, or of suggested lever changes: what goes with a marked part
   * that has no changes written in. Where nothing is given to show it, it is not offered.
   */
  onSheet?: (sheet: SuggestedSheet) => void
  /**
   * In place of the lists of findings and of changes: something that shows them on the part itself.
   * Not used for a MIDI file, which has no notation to show.
   */
  report?: (given: ScoreReportGiven) => ReactNode
}

/** The changes a check suggests, as a sheet to print: what it is called, the piece and part it is for, and its lines. */
export interface SuggestedSheet {
  kind: 'pedal' | 'lever'
  title: string
  /** For a lever harp: how it is tuned and which levers start up, as the part says it. */
  opening?: string
  rows: SheetRow[]
}

/** One thing the check found, with each place it happens and the bar of the file that is in. */
export interface ReportFinding {
  severity: Severity
  title: string
  message: string
  places: Array<{ at: number; where: string; measure: number; until?: number }>
}

/** What is handed to whatever shows the findings on the part. */
export interface ScoreReportGiven {
  /** The file with the pedal or lever changes written in. */
  xml: string
  /** Which part of it is the harp, counting from 0. */
  harpPart: number
  findings: ReportFinding[]
  /** Play the part from the bar before a place. */
  onPlay: (at: number) => void
  /** Each pedal change, or lever change, of the plan, with the means of seeing other ways of making it and of taking one. */
  ways?: {
    kind: 'pedal' | 'lever'
    steps: Array<{ step: number; at: number; where: string; measure: number; way: PedalWay }>
    /** Other ways for one change: each is the whole part planned again, so it is worked out when asked for. */
    others: (step: number) => PedalAlternative[]
    choose: (pins: Pin[]) => void
    /** The choices made so far, in words, each with the means of taking it back. */
    chosen: Array<{ text: string; remove: () => void }>
  }
}

/** A part named as a harp, in the languages scores come in, or by the usual abbreviations; not a harpsichord or an arpeggiator. */
const HARP_NAME = /(^|[^a-z])(harps?|harfen?|arpa|harpes?|harfa|hp|hrp|hpe)(?![a-z])|арфа/i

/** The part to check first: one named as a harp, failing that one on two staves, failing that the first. */
function likelyHarp(score: ParsedScore): number {
  const named = score.parts.findIndex(part => HARP_NAME.test(part.name))
  if (named >= 0) return named
  return Math.max(0, score.parts.findIndex(part => part.twoStaves))
}
/** How the composer last asked for the marked part, kept while the panel is away. */
const rememberedMarking = { options: DEFAULT_MARKING, lever: 'below' as MarkingOptions['placement'], leverChanges: true }
/** Parts with more notes than this take long enough to check that the page says it is working. */
const LONG_PART = 1200

const SECTION: Record<Severity, string> = {
  problem: 'To fix',
  warning: 'To look at',
  note: 'Worth knowing'
}

const STATUS: Record<Severity, string> = {
  problem: 'status status-bad',
  warning: 'status status-warn',
  note: 'status'
}

/**
 * The text of an XML file. Most are UTF-8, but some programs write UTF-16, with
 * or without a mark at the start to say so. The marked copy is saved as UTF-8,
 * so the file's own statement of its encoding is put right as well.
 */
function decodeXml(bytes: Uint8Array): string {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
    : bytes[0] === 0x3c && bytes[1] === 0 ? 'utf-16le'
    : bytes[0] === 0 && bytes[1] === 0x3c ? 'utf-16be'
    : 'utf-8'
  const text = new TextDecoder(encoding).decode(bytes)
  return text.replace(/^(\s*<\?xml[^>]*?encoding=["'])[^"']+/i, '$1UTF-8')
}

async function readScoreFile(file: File): Promise<{ xml: string; score: ParsedScore }> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  // A standard MIDI file starts "MThd"; some programs wrap one in a RIFF container, where it starts a few bytes in
  const header = [0x4d, 0x54, 0x68, 0x64]
  const midiAt = Array.from({ length: Math.min(64, Math.max(0, bytes.length - 3)) }, (_, at) => at).find(at => header.every((byte, i) => bytes[at + i] === byte))
  if (midiAt !== undefined) return { xml: '', score: parseMidi(midiAt === 0 ? buffer : buffer.slice(midiAt)) }
  // Called a MIDI file but not one: say so, and not that it is bad MusicXML
  if (/\.midi?$/i.test(file.name)) {
    throw new ScoreReadError(bytes.length === 0
      ? `“${file.name}” is empty.`
      : `“${file.name}” is not a standard MIDI file. Export it again from your sequencer as a Standard MIDI File (.mid).`)
  }
  // A compressed .mxl file is a zip archive, which starts "PK"
  const xml = bytes[0] === 0x50 && bytes[1] === 0x4b ? await unzipMusicXml(buffer) : decodeXml(bytes)
  return { xml, score: parseMusicXml(xml) }
}

/**
 * What has been worked out for a part, kept with the part itself: coming back to
 * the Score tab, or to a pace or tuning tried before, need not work it out again.
 */
const worked = new WeakMap<ScorePart, Map<string, unknown>>()
function remembered<T>(part: ScorePart, key: string, work: () => T): T {
  const kept = worked.get(part) ?? new Map<string, unknown>()
  worked.set(part, kept)
  if (!kept.has(key)) kept.set(key, work())
  return kept.get(key) as T
}

const duration = (seconds: number) => {
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  return minutes > 0 ? `${minutes} min ${whole % 60} s` : `${whole} s`
}

/** What each kind of finding is called, so that a long report can be read at a glance. */
const TITLES: Record<string, string | [pedal: string, lever: string]> = {
  'too-fast': ['No time to move a pedal', 'No time to flip a lever'],
  crowded: ['Too many pedals for one foot', 'Too many levers at once'],
  tight: ['Hurried pedal change', 'Hurried lever change'],
  ringing: ['Pedal moved under a sounding string', 'Lever flipped under a sounding string'],
  'chromatic-run': 'A passage no harpist could pedal',
  'hurried-run': 'Hurried pedal changes one after another',
  'gliss-pedal': 'Pedal change during a glissando',
  'cut-short': ['Note cut short by a pedal change', 'Note cut short by a lever change'],
  'hand-split': 'Chord that two hands cannot share',
  staves: 'More than two staves',
  'respell-by-time': 'Played on a different string each time through',
  impossible: 'Notes that cannot sound together',
  'too-many': 'More notes than eight fingers',
  'hand-notes': 'Too many notes for one hand',
  span: 'Stretch too wide for one hand',
  repeated: 'One string repeated very fast',
  range: 'Out of range',
  'right-hand-low': 'Right hand too low',
  'harmonic-range': 'Harmonic out of range',
  'fixed-string': 'Lowest strings, which have no pedal',
  glissando: 'Glissando',
  easier: 'A respelling would take the hurry away',
  double: 'Double sharp or flat',
  repeats: 'Repeats not followed',
  'not-in-tuning': 'Not a note this harp has',
  respell: 'Played on the neighbouring string',
  'hand-busy': 'Left hand has no rest for a lever',
  'many-flips': 'A great many lever changes'
}
const titleOf = (kind: string, pedal: boolean): string => {
  const title = TITLES[kind]
  if (!title) return kind.charAt(0).toUpperCase() + kind.slice(1).replace(/-/g, ' ')
  return typeof title === 'string' ? title : title[pedal ? 0 : 1]
}

/** Where an issue arises. Each place plays the music from the bar before it, on the harp. */
function Places({ issue, onPlay }: { issue: Issue; onPlay: (at: number) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? issue.places : issue.places.slice(0, 6)
  const more = issue.places.length - shown.length
  return (
    <span className="issue-places">
      {shown.map((place, index) => (
        <Fragment key={place.where}>
          {index > 0 && ' · '}
          <button type="button" className="place" onClick={() => onPlay(place.at)} title="Play from the bar before this, on the harp">
            {place.where}
          </button>
        </Fragment>
      ))}
      {more > 0 && (
        <>
          {' · '}
          <button type="button" className="place" onClick={() => setAll(true)}>and {more} more</button>
        </>
      )}
    </span>
  )
}

/** The tempo to assume: typed freely, and taken up when the typing is done. */
function TempoField({ value, onChange }: { value: number; onChange: (bpm: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const typed = Number(text)
    const bpm = Number.isFinite(typed) && typed > 0 ? Math.max(20, Math.min(400, Math.round(typed))) : value
    setText(String(bpm))
    if (bpm !== value) onChange(bpm)
  }
  return (
    <input
      className="field score-tempo"
      type="number"
      inputMode="numeric"
      min={20}
      max={400}
      value={text}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') commit()
      }}
    />
  )
}

/** How much a pedal change or a lever flip asks of the harpist: what colours it, and the edge of its row. */
const pedalTrouble = (change: PlannedChange): 'bad' | 'warn' | '' =>
  change.verdict === 'too-fast' || change.crowded || change.duringGliss || change.hurriedRun || change.inRun ? 'bad'
    : change.verdict === 'tight' || change.cutShort ? 'warn' : ''
const leverTrouble = (flip: LeverFlip): 'bad' | 'warn' | '' =>
  flip.verdict === 'too-fast' || flip.handBusy || flip.crowded ? 'bad' : flip.verdict === 'tight' || flip.cutShort ? 'warn' : ''
const worst = (troubles: string[]): string => (troubles.includes('bad') ? 'is-bad' : troubles.includes('warn') ? 'is-warn' : '')

/** The pedals a step moves, each with the time there is for it: the left foot's in one column, the right foot's in the next, as the feet are. */
function StepChanges({ changes }: { changes: PlannedChange[] }) {
  const foot = (name: Foot) => changes.filter(change => change.foot === name)
  return (
    <span className="feet">
      {(['left', 'right'] as const).map(name => (
        <span key={name} className="foot" aria-label={foot(name).length > 0 ? `${name} foot` : undefined}>
          {foot(name).map((change, index) => (
            <span key={`${change.letter}${index}`} className="timed-change">
              <span className="mark note-text">{noteName(change.letter, change.to, true)}</span>
              {change.seconds !== null && (
                <span
                  className={pedalTrouble(change) === 'bad' ? 'status status-bad' : pedalTrouble(change) === 'warn' ? 'status status-warn' : 'timed-seconds'}
                  title={[
                    change.afterGliss
                      ? `${change.seconds.toFixed(1)} seconds between the end of the glissando and the first ${noteName(change.letter, change.to, true)}`
                      : `${change.seconds.toFixed(1)} seconds between the last ${noteName(change.letter, change.from, true)} and the first ${noteName(change.letter, change.to, true)}`,
                    change.duringGliss ? 'a glissando is passing over the strings' : '',
                    change.hurriedRun ? 'one of several hurried changes in a row for this foot' : '',
                    change.cutShort ? `${change.held ?? 'the note before'} has to be stopped early` : ''
                  ].filter(Boolean).join('; ')}
                >
                  {inTime(change.seconds)}
                </span>
              )}
            </span>
          ))}
        </span>
      ))}
    </span>
  )
}

/** The findings that come from the levers and so differ from one tuning to another. */
const LEVER_KINDS = ['not-in-tuning', 'too-fast', 'crowded', 'hand-busy', 'tight', 'ringing', 'cut-short']

/**
 * The pedal steps as they are best read: a stretch reported as a whole as
 * unplayable (a fast chromatic run) is one line, not a column of changes with
 * no time for any of them.
 */
function foldRuns<Row extends { changes: PlannedChange[] }>(rows: Array<Row | Row[]>): Array<Row | Row[] | { run: Row[] }> {
  const folded: Array<Row | Row[] | { run: Row[] }> = []
  for (const row of rows) {
    const inRun = !Array.isArray(row) && row.changes.length > 0 && row.changes.every(change => change.inRun)
    const last = folded[folded.length - 1]
    if (inRun && last && 'run' in last) last.run.push(row)
    else folded.push(inRun ? { run: [row] } : row)
  }
  return folded
}

/** Which levers are up, in words: whole notes where every octave agrees, single strings otherwise. */
function leversText(levers: boolean[]): string {
  const up = leversUp(levers)
  return up.length === 0 ? 'Every lever down' : `Up: ${up.join(', ')}`
}

/** The levers a step flips, each with the time there is for it. */
function StepFlips({ flips }: { flips: LeverFlip[] }) {
  return (
    <span className="moves">
      {flips.map((flip, index) => (
        <span key={`${flip.string}:${index}`} className="timed-change">
          <span className="mark note-text">{flip.name.replace(' to ', ' → ')}</span>
          <span
            className={leverTrouble(flip) === 'bad' ? 'status status-bad' : leverTrouble(flip) === 'warn' ? 'status status-warn' : 'timed-seconds'}
            title={[
              `${(flip.window ?? flip.seconds).toFixed(1)} seconds since this string was last played`,
              flip.window !== undefined && flip.window - flip.seconds > 0.05 ? `${flip.seconds.toFixed(1)} of them for this lever, with the left hand free` : '',
              flip.handBusy ? 'the left hand has no rest of its own for it' : '',
              flip.cutShort ? `${flip.held ?? 'the note before'} has to be stopped early` : ''
            ].filter(Boolean).join('; ')}
          >
            {inTime(flip.seconds)}
          </span>
        </span>
      ))}
    </span>
  )
}

function ScorePanel({
  mode, loaded, onLoaded, chartSteps, onUseAsChart, onTry, tuning, onUseAsLeverChart, onTryLevers, onTuningChange,
  onSound, onPlaySetting, onPlayLevers, onDamp, onPlayingChange, onView, dropped, onDroppedTaken, hearOnly = false, report, onSheet
}: ScorePanelProps) {
  const tryWord = hearOnly ? 'Hear' : 'Set harp'
  const tryTitle = hearOnly ? 'Hear the harp as it is set from here on' : 'Set the harp as it is from here on, to see and hear it'
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [marking, setMarkingState] = useState<MarkingOptions>(rememberedMarking.options)
  const setMarking = (options: MarkingOptions) => {
    rememberedMarking.options = options
    setMarkingState(options)
  }
  // Lever changes are drawn as a little staff, which wants more room than letters: under the staves unless asked otherwise
  const [leverPlacement, setLeverPlacementState] = useState<MarkingOptions['placement']>(rememberedMarking.lever)
  const setLeverPlacement = (placement: MarkingOptions['placement']) => {
    rememberedMarking.lever = placement
    setLeverPlacementState(placement)
  }
  const [leverChanges, setLeverChangesState] = useState(rememberedMarking.leverChanges)
  const [flash, setFlash] = useFlash()
  const input = useRef<HTMLInputElement>(null)
  const isPedal = mode === 'pedal'
  // The marked part comes in two versions: with the pedal (or lever) changes written in, and without them
  const withChanges = isPedal ? marking.changes : leverChanges
  const setWithChanges = (changes: boolean) => {
    if (isPedal) return setMarking({ ...marking, changes })
    rememberedMarking.leverChanges = changes
    setLeverChangesState(changes)
  }

  // Opening or closing a part replaces what the keyboard was on. So that it is not left nowhere
  // (and a screen reader hears what has come), it goes to the name of the part, or back to the file chooser.
  const fileName = useRef<HTMLElement>(null)
  const opened = loaded?.fileName ?? null
  const wasOpen = useRef(opened)
  useEffect(() => {
    if (wasOpen.current === opened) return
    wasOpen.current = opened
    if (document.activeElement && document.activeElement !== document.body) return
    if (opened) fileName.current?.focus()
    else input.current?.focus()
  }, [opened])
  const paces = isPedal ? PEDAL_PACES : LEVER_PACES

  const open = useCallback(async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const { xml, score } = await readScoreFile(file)
      onLoaded({ fileName: file.name, xml, score, part: likelyHarp(score), assumedTempo: DEFAULT_TEMPO, pace: 'standard' })
    } catch (problem) {
      setError(problem instanceof ScoreReadError
        ? problem.message
        : `“${file.name}” could not be read. Export the part from your notation program as MusicXML (.musicxml or .mxl), or from your sequencer as a MIDI file, and try again.`)
    }
  }, [onLoaded])

  // A file dropped anywhere else on the page is opened here
  useEffect(() => {
    if (!dropped) return
    onDroppedTaken?.()
    open(dropped)
  }, [dropped, onDroppedTaken, open])

  /** A short part with the usual mistakes in it, to show what a check finds. */
  const openExample = async () => {
    setError('')
    const name = isPedal ? 'study-for-harp' : 'air-for-lever-harp'
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}examples/${name}.musicxml`)
      if (!response.ok) throw new Error(String(response.status))
      const xml = await response.text()
      const score = parseMusicXml(xml)
      onLoaded({ fileName: `${score.title} (example).musicxml`, xml, score, part: likelyHarp(score), assumedTempo: DEFAULT_TEMPO, pace: 'standard' })
    } catch {
      setError('The example could not be loaded. Check your connection and try again.')
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    open(e.dataTransfer.files[0])
  }

  // The part to check, with the composer's tempo if the file had none
  const part = useMemo<ScorePart | null>(() => {
    const chosen = loaded?.score.parts[loaded.part]
    if (!chosen) return null
    return chosen.tempoAssumed ? { ...chosen, tempos: [{ at: 0, bpm: loaded.assumedTempo }] } : chosen
  }, [loaded])

  const pace = paces.find(p => p.id === loaded?.pace) ?? paces[1]
  const keepSpelling = loaded?.keepSpelling ?? false
  const pins = loaded?.pins ?? []
  const pinsKey = pins.map(pin => `${pin.from}:${pin.to}:${pin.pitchClass}:${pin.letter}`).join(',')

  // A long part takes a moment to work out. So that the page can say so, the
  // work waits until "checking" has been shown; a short part is done at once.
  const long = (part?.notes.length ?? 0) > LONG_PART
  const asked = useMemo(() => ({}), [part, pace, isPedal, keepSpelling, tuning]) // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState<object | null>(null)
  useEffect(() => {
    if (!long) return
    const timer = window.setTimeout(() => setShown(asked), 40)
    return () => window.clearTimeout(timer)
  }, [asked, long])
  const waiting = long && shown !== asked

  // The part as the file gave it is what results are kept under; the tempo typed in is part of what was asked
  const source = loaded?.score.parts[loaded.part] ?? null
  const asKept = `${pace.id}|${part?.tempos.map(tempo => `${tempo.at}:${tempo.bpm}`).join(',') ?? ''}`
  const tuningKey = LETTERS.map(letter => tuning[letter][0]).join('')
  const pedals = useMemo(
    () => (part && source && isPedal && !waiting
      ? remembered(source, `pedal|${asKept}|${keepSpelling}|${pinsKey}`, () => analysePart(part, { ...pace.options, keepSpelling, pins }))
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the pins are told apart by their key
    [part, source, asKept, pace, isPedal, keepSpelling, pinsKey, waiting]
  )
  const levers = useMemo(
    () => (part && source && !isPedal && !waiting
      ? remembered(source, `lever|${asKept}|${tuningKey}|${pinsKey}`, () => analyseLeverPart(part, tuning, { ...pace.options, pins }))
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the pins are told apart by their key
    [part, source, asKept, tuningKey, pace, isPedal, tuning, pinsKey, waiting]
  )
  const analysis = pedals ?? levers

  // ---- Playing the part on the harp: every note on its string, every change when a harpist would make it
  const timeline = useMemo(() => {
    if (!part || !analysis) return []
    const steps = pedals
      ? pedals.steps.slice(1).map(step => ({ at: step.at, released: Math.max(...step.changes.map(change => change.after ?? -Infinity)) }))
      : levers!.steps.slice(1).map(step => ({ at: step.at, released: Math.max(...step.flips.map(flip => flip.after)) }))
    return buildTimeline(part, analysis.strings, steps)
  }, [part, pedals, levers, analysis])
  /** Where the playing has got to, in words; null when nothing is playing. */
  const [playingAt, setPlayingAt] = useState<string | null>(null)
  /** While it plays: where in the part the pedals or levers were last moved, to show that row in the list. */
  const [playingStep, setPlayingStep] = useState<number | null>(null)
  /** In a long list, show only the changes that need attention. */
  const [onlyTrouble, setOnlyTrouble] = useState(false)
  const stopPlaying = useRef<(() => void) | null>(null)
  /** The marked file as it was last made for the report, and what it was made from: it is not made again for nothing. */
  const reportXml = useRef<{ from: unknown[]; xml: string } | null>(null)

  const stop = useCallback(() => {
    if (stopPlaying.current) {
      stopPlaying.current()
      stopPlaying.current = null
      onDamp()
    }
    setPlayingAt(null)
    setPlayingStep(null)
  }, [onDamp])

  /** Play from the beginning, or from the bar before a place in the part. */
  const play = (position?: number) => {
    if (!part || !analysis) return
    stop()
    const bar = position === undefined ? 0 : Math.max(0, locate(part, position).bar - 1)
    const from = secondsAt(part, part.bars[bar]?.start ?? 0)
    const setStep = (index: number) => {
      if (pedals) onPlaySetting(pedals.steps[index].setting)
      else if (levers) onPlayLevers(levers.steps[index].levers)
      setPlayingStep((pedals ? pedals.steps[index] : levers?.steps[index])?.at ?? null)
    }
    setStep(stepBefore(timeline, from))
    setPlayingAt(describePosition(part, part.bars[bar]?.start ?? 0, false))
    stopPlaying.current = playTimeline(timeline, from, {
      sound: onSound,
      step: setStep,
      where: setPlayingAt,
      end: () => {
        stopPlaying.current = null
        setPlayingAt(null)
        setPlayingStep(null)
      }
    })
  }

  // Playing stops when the part or its analysis changes, and when the panel goes away
  useEffect(() => () => {
    stopPlaying.current?.()
    stopPlaying.current = null
    setPlayingAt(null)
  }, [timeline])

  const isPlaying = playingAt !== null
  useEffect(() => {
    onPlayingChange?.(isPlaying)
  }, [isPlaying, onPlayingChange])
  useEffect(() => () => onPlayingChange?.(false), [onPlayingChange])

  // Escape stops it (and, as everywhere, damps the strings)
  useEffect(() => {
    if (playingAt === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [playingAt, stop])

  // The same part on each of the usual tunings, to show which suits it best
  const tunings = useMemo(() => {
    if (!part || isPedal || waiting) return []
    const options = matchTuning(tuning) ? LEVER_TUNINGS : [...LEVER_TUNINGS, { id: 'custom', name: 'Your tuning', hint: '', open: tuning }]
    return options.map(preset => {
      const result = analyseLeverPart(part, preset.open, pace.options)
      // Only what depends on the tuning: the hands and the range are the same on all
      const about = (severity: Severity) => result.issues
        .filter(issue => issue.severity === severity && LEVER_KINDS.includes(issue.kind))
        .reduce((sum, issue) => sum + issue.places.length, 0)
      return { preset, flips: result.flips.length, problems: about('problem'), warnings: about('warning') }
    })
  }, [part, pace, isPedal, tuning, waiting])

  const picker = (
    <input
      ref={input}
      type="file"
      accept=".musicxml,.mxl,.xml,.mid,.midi,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml,audio/midi"
      className="visually-hidden"
      onChange={e => {
        open(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )

  if (loaded && part && waiting) {
    return (
      <div className="panel score-panel">
        <header className="panel-head">
          <div className="score-file">
            <strong className="score-file-name">{loaded.fileName}</strong>
          </div>
        </header>
        <p className="callout" role="status">
          Working out the {isPedal ? 'pedalling' : 'lever changes'} for {part.notes.length.toLocaleString()} notes…
        </p>
      </div>
    )
  }

  if (!loaded || !part || !analysis) {
    return (
      <div className="panel">
        <header className="panel-head">
          <p className="panel-intro">
            Open a harp part you have written to find out whether a harpist can play it: the {isPedal ? 'pedalling' : 'lever changes'} worked
            out bar by bar, the time there is for each {isPedal ? 'pedal change' : 'lever'} at your tempo, chords and stretches the hands
            cannot manage, and notes that would be better spelled another way.
          </p>
        </header>
        <label
          className={`dropzone ${dragging ? 'is-over' : ''}`}
          onDragOver={e => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          {picker}
          <span className="dropzone-title">Drop a MusicXML or MIDI file here, or choose one</span>
          <span className="muted">
            In Dorico, Sibelius, MuseScore or Finale, export the score or just the harp part as MusicXML (.musicxml or .mxl).
            From a sequencer, export a MIDI file: it gives the pedalling, though not the spelling or the hands.
          </span>
        </label>
        {error && <p className="callout callout-bad" role="alert">{error}</p>}
        <p className="muted score-privacy">The file is read here in your browser. It is not uploaded anywhere.</p>
        <p className="score-example">
          <button className="btn btn-sm" onClick={openExample}>Open an example</button>
          <span className="muted">
            A short {isPedal ? 'study for pedal harp' : 'air for lever harp'} with the usual mistakes written into it, to see what the check finds.
          </span>
        </p>
      </div>
    )
  }

  // Counted by place: one kind of trouble in twenty bars is twenty things to fix
  const places = (severity: Severity) => analysis.issues
    .filter(issue => issue.severity === severity)
    .reduce((sum, issue) => sum + issue.places.length, 0)
  const problems = places('problem')
  const warnings = places('warning')
  const changeCount = pedals ? pedals.changes.length : levers!.flips.length
  const set = (values: Partial<LoadedScore>) => onLoaded({ ...loaded, ...values })
  const title = loaded.score.title || loaded.fileName.replace(/\.(musicxml|mxl|xml|mid|midi)$/i, '')
  const isMidi = loaded.score.format === 'midi'
  const thing = isPedal ? 'pedal' : 'lever'

  // The same respelling often recurs in a bar: say it once
  const respellings = pedals
    ? [...new Set(pedals.respellings.map(r => `${r.where}|${r.written}|${r.playAs}`))].map(line => line.split('|'))
    : []

  const useAsChart = () => {
    if (chartSteps > 0 && !window.confirm(`Replace the ${chartSteps} ${chartSteps === 1 ? 'step' : 'steps'} in the ${thing} chart with this? (Undo brings them back.)`)) return
    // The chart keeps what the score found about each change: it would be wrong to call "easy" there what has no time here
    const timingOf = (changes: Array<{ verdict: string; seconds: number | null; crowded?: boolean }>, crowded: (change: never) => boolean): StepTiming | undefined => {
      if (changes.length === 0) return undefined
      const times = changes.map(change => change.seconds).filter((s): s is number => s !== null)
      const impossible = changes.some(change => change.verdict === 'too-fast' || crowded(change as never))
      return {
        verdict: impossible ? 'impossible' : changes.some(change => change.verdict === 'tight') ? 'tight' : 'fine',
        seconds: times.length > 0 ? Math.min(...times) : null
      }
    }
    if (pedals) {
      onUseAsChart(title, pedals.steps.map(step => ({
        label: step.label, pedals: step.setting, timing: timingOf(step.changes, (change: PlannedChange) => change.crowded || Boolean(change.duringGliss))
      })))
    } else {
      onUseAsLeverChart(title, levers!.steps.map(step => ({
        label: step.label, levers: step.levers, timing: timingOf(step.flips, (flip: LeverFlip) => flip.handBusy || Boolean(flip.crowded))
      })))
    }
  }

  const copyReport = async () => {
    const text = pedals
      ? reportText(title, part, pedals)
      : [
          `${title || 'Untitled'}: ${part.name}, checked for lever harp tuned in ${matchTuning(tuning)?.name ?? 'a custom tuning'}`,
          '',
          ...(levers!.issues.length === 0 ? ['Nothing a harpist would object to was found.'] : []),
          ...levers!.issues.map(issue => `[${issue.severity}] ${issue.places.slice(0, 8).map(place => place.where).join('; ')}: ${issue.message}`),
          '',
          'Levers',
          `Start: ${leversText(levers!.steps[0].levers)}`,
          ...foldRepeatedSteps(levers!.steps.slice(1)).map(row => Array.isArray(row)
            ? `${describeRun(row)}: as before`
            : `${row.label}: ${row.flips.map(flip => `${flip.name} (${inTime(flip.seconds)})`).join(', ')}`)
        ].join('\n')
    setFlash((await copyText(text)) ? 'Report copied' : 'Could not copy')
  }

  /** The composer's file with the markings written in, as the options say. */
  /** The file with the markings written in, and what each of them is. */
  const leverOpening = () => `Lever harp tuned in ${matchTuning(tuning)?.name ?? 'a tuning of its own'}\n${leversText(levers!.steps[0].levers).replace('Up:', 'Levers up:')}`
  const marked = (changes = withChanges) => (pedals
    ? markedPart(loaded.xml, part, pedals, { ...marking, changes })
    : markedLeverPart(loaded.xml, part, levers!, leverOpening(), { placement: leverPlacement, changes }))
  const markedXml = (changes = withChanges): string => marked(changes).xml
  /** What each version is called, in full. */
  const versionName = `Marked part, ${withChanges ? 'with' : 'without'} ${thing} changes`
  const sheetName = isPedal ? 'Suggested pedalling' : 'Suggested lever changes'
  /** The same, to be read as notation and laid out: every marking with the place it stands at, in words. */
  const markedView = (): MarkedPartView => {
    const { xml, markings } = marked()
    return {
      xml,
      title: `${title}: ${part.name}${withChanges ? '' : `, without ${thing} changes`}`,
      harpPart: part.index,
      fileName: markedName,
      markings: markings.map(marking => ({ ...marking, where: describePosition(part, marking.at) })),
      tuning: pedals ? undefined : tuning
    }
  }
  const markedName = `${loaded.fileName.replace(/\.(musicxml|mxl|xml)$/i, '')} (${withChanges ? 'with' : 'without'} ${thing} changes).musicxml`

  // The findings on the part itself, where there is something to show them: each place with the bar of the file it is in
  const onPart = Boolean(report) && !isMidi
  let reported: ReactNode = null
  if (onPart) {
    const from = [loaded.xml, part, pedals, levers, JSON.stringify({ ...marking, changes: true }), leverPlacement, tuning]
    // The check itself always shows the changes it suggests, whichever version is to be taken away
    if (!reportXml.current || reportXml.current.from.some((value, i) => value !== from[i])) reportXml.current = { from, xml: markedXml(true) }
    const measureOf = (at: number) => {
      const bar = locate(part, at).bar
      return part.bars[bar]?.written ?? bar
    }
    reported = report!({
      xml: reportXml.current.xml,
      harpPart: part.index,
      onPlay: play,
      findings: analysis.issues.map(issue => ({
        severity: issue.severity,
        title: titleOf(issue.kind, isPedal),
        message: issue.message,
        places: issue.places.map(place => ({ at: place.at, where: place.where, measure: measureOf(place.at), until: place.until === undefined ? undefined : Math.max(measureOf(place.at), measureOf(place.until)) }))
      })),
      ways: (() => {
        const steps = (pedals ?? levers!).steps
          .map((step, index) => ({ step: index, at: step.at, where: describePosition(part, step.at), measure: measureOf(step.at), again: step.again }))
          .filter(step => step.step > 0 && !step.again)
          .map(({ again: _again, ...step }) => ({ ...step, way: pedals ? pedalWay(pedals, step.step) : leverWay(levers!, step.step) }))
        return {
          kind: pedals ? 'pedal' as const : 'lever' as const,
          steps,
          others: (step: number) => (pedals
            ? pedalAlternatives(part, pedals, step, { ...pace.options, keepSpelling, pins })
            : leverAlternatives(part, tuning, levers!, step, { ...pace.options, pins })),
          choose: (more: Pin[]) => set({ pins: [...pins, ...more] }),
          // Choices made together (two notes that change places) are one choice, and are taken back together
          chosen: [...new Set(pins.map(pin => pin.from))].map(from => {
            const together = pins.filter(pin => pin.from === from)
            const names = together.map(pin => {
              // The note by its name on the string it would otherwise have, and on the one chosen: "G♯ as A♭"
              const [chosen, other] = [optionsFor(pin.pitchClass).find(found => found.letter === pin.letter), optionsFor(pin.pitchClass).find(found => found.letter !== pin.letter)]
              const name = (option?: { letter: typeof pin.letter; accidental: Parameters<typeof noteName>[1] }) => (option ? noteName(option.letter, option.accidental) : pin.letter)
              return other ? `${name(other)} as ${name(chosen)}` : name(chosen)
            })
            return {
              text: `${names.join(' and ')} from ${describePosition(part, from)}`,
              remove: () => set({ pins: pins.filter(pin => pin.from !== from) })
            }
          })
        }
      })()
    })
  }

  const renderIssues = (severities: Severity[]) => severities.map(severity => {
    const list = analysis.issues.filter(issue => issue.severity === severity)
    if (list.length === 0) return null
    return (
      <section key={severity} className="score-section">
        <h3 className="label">{SECTION[severity]}</h3>
        <ul className="issues">
          {list.map(issue => (
            <li key={issue.kind + issue.message} className={`issue issue-${severity}`}>
              <div className="issue-head">
                <strong className="issue-title">{titleOf(issue.kind, isPedal)}</strong>
                <span className="issue-count">{issue.places.length === 1 ? '1 place' : `${issue.places.length} places`}</span>
              </div>
              <span className={STATUS[severity]}><Places issue={issue} onPlay={play} /></span>
              <p>{issue.message}</p>
            </li>
          ))}
        </ul>
      </section>
    )
  })

  return (
    <div className="panel score-panel">
      <header className="panel-head">
        <div className="score-file">
          <strong className="score-file-name" tabIndex={-1} ref={fileName}>{loaded.fileName}</strong>
          <label className="btn btn-sm btn-ghost">
            {picker}
            Open another
          </label>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setError('')
              onLoaded(null)
            }}
          >
            Close
          </button>
        </div>
        {error && <p className="callout callout-bad" role="alert">{error} The part shown is still the one opened before.</p>}

        <div className="score-settings">
          {loaded.score.parts.length > 1 && (
            <label className="score-setting">
              <span className="label">Part</span>
              <select className="field" value={loaded.part} onChange={e => set({ part: Number(e.target.value), pins: [] })}>
                {loaded.score.parts.map((p, i) => <option key={i} value={i}>{p.name}</option>)}
              </select>
            </label>
          )}
          <div className="score-setting">
            <span
              className="label"
              id="pace-label"
              title={`Who is taken to be playing, which sets how long a ${thing} change is taken to need. Harpists give no single figure, so this is a rule of thumb.`}
            >
              Player
            </span>
            <div className="segmented" role="group" aria-labelledby="pace-label">
              {paces.map(p => (
                <button key={p.id} aria-pressed={pace.id === p.id} title={p.hint} onClick={() => set({ pace: p.id })}>{p.label}</button>
              ))}
            </div>
          </div>
          {isPedal && !isMidi && (
            <label
              className="check score-setting"
              title="Work out the pedalling for the notes exactly as you spelled them. Off, a note may be given to a neighbouring string (G♯ played as A♭, say) where that saves a pedal change or makes an impossible one possible."
            >
              <input type="checkbox" checked={keepSpelling} onChange={e => set({ keepSpelling: e.target.checked })} />
              Keep my spelling
            </label>
          )}
          {loaded.score.parts[loaded.part].tempoAssumed && (
            <label className="score-setting" title="The file gives no tempo, so the time for each change is worked out from this one">
              <span className="label">Tempo</span>
              <TempoField value={loaded.assumedTempo} onChange={bpm => set({ assumedTempo: bpm })} />
              <span className="muted">quarter notes a minute (the file gives none)</span>
            </label>
          )}
        </div>
        {!isPedal && (
          <p className="muted score-footnote">
            Checked for a 34-string lever harp tuned in {matchTuning(tuning)?.name ?? 'your custom tuning'}. {hearOnly ? 'The tuning is chosen on the lever chart.' : 'Change the tuning below the strings to compare.'}
          </p>
        )}
      </header>

      <div className={`verdict ${problems ? 'callout-bad' : warnings ? 'callout-warn' : 'callout-good'} callout`} role="status">
        <strong>
          {problems > 0
            ? `${problems} ${problems === 1 ? 'place' : 'places'} a harpist could not play as written`
            : warnings > 0
              ? `Playable, with ${warnings} ${warnings === 1 ? 'place' : 'places'} to look at`
              : 'Nothing here a harpist would object to'}
        </strong>
        {part.name} · {analysis.barCount} {analysis.barCount === 1 ? 'bar' : 'bars'}{part.repeats === 'followed' ? ` (${part.bars.length} with repeats)` : ''} · {duration(analysis.seconds)} · {analysis.noteCount} {analysis.noteCount === 1 ? 'note' : 'notes'} · {changeCount} {thing} {changeCount === 1 ? 'change' : 'changes'}
      </div>

      {(loaded.score.warnings ?? []).map(warning => (
        <p key={warning} className="callout callout-warn" role="note">{warning}</p>
      ))}

      <div className="panel-actions">
        <button
          className={`btn btn-sm transport ${playingAt === null ? '' : 'is-playing'}`}
          onClick={() => (playingAt === null ? play() : stop())}
          aria-label={playingAt === null ? 'Play the part on the harp' : 'Stop playing'}
          title={`Hear the part on the harp, with the ${thing}s moving when the harpist would move them. A place in the list below plays from just before it.`}
        >
          <span className="transport-sign" aria-hidden="true" />
          {playingAt === null ? 'Play' : <span className="playing-at">{playingAt}</span>}
        </button>
        {!isMidi && (
          <>
            <select
              className="field marked-version"
              value={withChanges ? 'with' : 'without'}
              aria-label="Which version of the marked part"
              title={isPedal
                ? 'With pedal changes: each change is written under the note it is for. Without: the part has the opening setting, the settings at rehearsal marks and glissandi, and the respelled notes, for a harpist who prefers to work out the changes; what is suggested is on a separate sheet.'
                : 'With lever changes: each change is written where the hand can make it. Without: the part has the tuning and the levers that start up, for a harpist who prefers to work out the changes; what is suggested is on a separate sheet.'}
              onChange={e => setWithChanges(e.target.value === 'with')}
            >
              <option value="with">With {thing} changes</option>
              <option value="without">Without {thing} changes</option>
            </select>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => onView(markedView())}
              title={`${versionName}: see it as notation, and print it or save it as a PDF`}
            >
              View marked part
            </button>
            <button
              className="btn btn-sm"
              onClick={() => download(markedXml(), markedName)}
              title={`${versionName}: save a copy of the file with the markings written in`}
            >
              Download marked part
            </button>
            {onSheet && (
              <button
                className="btn btn-sm"
                onClick={() => onSheet({
                  kind: isPedal ? 'pedal' : 'lever',
                  title: `${title || 'Untitled'}: ${part.name}`,
                  opening: isPedal ? undefined : leverOpening(),
                  rows: pedals ? pedallingSheet(part, pedals) : leverSheet(part, levers!)
                })}
                title={`A sheet of the ${thing} changes this check suggests, to print and send with a part that has none written in`}
              >
                {sheetName}
              </button>
            )}
          </>
        )}
        <button className={`btn btn-sm ${isMidi ? 'btn-primary' : ''}`} onClick={useAsChart} title={`Make this the ${thing} chart for the piece`}>
          Use as {thing} chart
        </button>
        <button className="btn btn-sm btn-ghost" onClick={copyReport}>Copy report</button>
        <span className="flash" role="status">{flash}</span>
      </div>

      {loaded.score.parts.length > 1 && !HARP_NAME.test(part.name) && (
        <p className="callout callout-warn" role="status">
          No part in this file is named as a harp, so this is the part called “{part.name}”. If that is not the harp,
          choose it under Part above.
        </p>
      )}
      {!isMidi && !part.twoStaves && (
        <p className="muted score-footnote">
          This part is written on one staff, so the file does not say which hand plays what. Each chord is tried every
          way two hands could share it, and is reported only if none of them works; what one hand plays alone in a
          melody is not checked.
        </p>
      )}

      {isMidi && (
        <p className="muted score-footnote">
          Read from a MIDI file, which says which notes sound but not how they are spelled or which hand plays them.
          {isPedal
            ? ' The pedalling is worked out with a free choice of strings: spell each note as the pedals have it at that point. '
            : ' Each note is given to a string that can sound it. '}
          {part.twoStaves
            ? ' The two tracks are taken as the two hands. '
            : ' Each chord is tried every way two hands could share it. '}
          Chords played not quite together are read as chords.
        </p>
      )}

      {pedals && !isMidi && (
        <details className="score-options">
          <summary>What the marked part contains</summary>
          <div className="score-options-body">
            <label className="check">
              <input type="checkbox" checked={marking.respell} onChange={e => setMarking({ ...marking, respell: e.target.checked })} />
              Notes respelled onto the strings that play them
            </label>
            <label className="check">
              <input type="checkbox" checked={marking.atRehearsalMarks} onChange={e => setMarking({ ...marking, atRehearsalMarks: e.target.checked })} />
              The full setting again at each rehearsal mark
            </label>
            <label className="check">
              <input type="checkbox" checked={marking.atGlissandi} onChange={e => setMarking({ ...marking, atGlissandi: e.target.checked })} />
              The full setting wherever a glissando begins
            </label>
            <label className="score-setting">
              <span className="label">Full settings as</span>
              <select className="field" value={marking.settingAs} onChange={e => setMarking({ ...marking, settingAs: e.target.value as MarkingOptions['settingAs'] })}>
                <option value="both">A pedal diagram and letters</option>
                <option value="diagram">A pedal diagram only</option>
                <option value="letters">Letters only, right foot above left</option>
              </select>
            </label>
            <label className="score-setting">
              <span className="label">Markings go</span>
              <select className="field" value={marking.placement} onChange={e => setMarking({ ...marking, placement: e.target.value as MarkingOptions['placement'] })}>
                <option value="between">Between the staves</option>
                <option value="below">Below the staves</option>
                <option value="above">Above the staves</option>
              </select>
            </label>
            <p className="muted">
              The opening setting is always given, and each change is written with the right foot above the left. Not every
              notation program reads pedal diagrams from a file (Dorico is reported not to), so the setting is written in
              letters as well unless you choose otherwise. Between the staves is where most harp parts, and notation programs
              left to themselves, put pedal markings; some harpists prefer them under the lower staff.
            </p>
          </div>
        </details>
      )}

      {levers && !isMidi && (
        <details className="score-options">
          <summary>What the marked part contains</summary>
          <div className="score-options-body">
            <label className="score-setting">
              <span className="label">Markings go</span>
              <select className="field" value={leverPlacement} onChange={e => setLeverPlacement(e.target.value as MarkingOptions['placement'])}>
                <option value="below">Below the staves</option>
                <option value="between">Between the staves</option>
                <option value="above">Above the staves</option>
              </select>
            </label>
            <p className="muted">
              At the start, the tuning and the levers that begin up. Then each lever change, written where the left hand can
              first make it, as the string and what it becomes: F♯4 means raise the lever of the F above middle C. A lever
              moves one string only, so every change names its octave.
            </p>
          </div>
        </details>
      )}

      {onPart ? reported : renderIssues(['problem', 'warning'])}

      {pedals && !onPart && (
        <section className="score-section">
          <div className="score-section-head">
            <h3 className="label">Pedals</h3>
            {pedals.steps.length > 9 && pedals.changes.some(change => pedalTrouble(change)) && (
              <label className="check">
                <input type="checkbox" checked={onlyTrouble} onChange={e => setOnlyTrouble(e.target.checked)} />
                Only what needs attention
              </label>
            )}
          </div>
          <div className="score-step">
            <span className="score-step-label">Start</span>
            <span className="score-step-body">
              <PedalGlyph setting={pedals.steps[0].setting} unit={8} />
              <code className="note-text">{settingToText(pedals.steps[0].setting)}</code>
            </span>
            <button className="btn btn-sm btn-ghost" onClick={() => onTry(pedals.steps[0].setting)} title={tryTitle}>{tryWord}</button>
          </div>
          {pedals.steps.length > 1 && (
            <div className="score-step score-step-head" aria-hidden="true">
              <span />
              <span className="feet"><span className="label">Left foot</span><span className="label">Right foot</span></span>
              <span />
            </div>
          )}
          {foldRuns(foldRepeatedSteps(pedals.steps.slice(1))).map(row => {
            if ('run' in row) {
              const { run } = row
              const count = run.reduce((sum, step) => sum + step.changes.length, 0)
              return (
                <div key={run[0].at} className="score-step is-bad">
                  <span className="score-step-label">{run.length === 1 ? run[0].label : describeRun(run)}</span>
                  <span className="score-step-body">
                    <span className="status status-bad">{count} pedal changes, too many and too fast</span>
                    <span className="muted"> (see “{titleOf('chromatic-run', true)}” above)</span>
                  </span>
                  <button className="btn btn-sm btn-ghost" onClick={() => onTry(run[run.length - 1].setting)} title={tryTitle}>{tryWord}</button>
                </div>
              )
            }
            if (Array.isArray(row)) {
              if (onlyTrouble) return null
              const count = row.reduce((sum, step) => sum + step.changes.length, 0)
              return (
                <div key={row[0].at} className="score-step">
                  <span className="score-step-label">{describeRun(row)}</span>
                  <span className="score-step-body muted">{count === 1 ? 'The same pedal change as before' : `The same ${count} pedal changes as before`}</span>
                  <button className="btn btn-sm btn-ghost" onClick={() => onTry(row[row.length - 1].setting)} title={tryTitle}>{tryWord}</button>
                </div>
              )
            }
            const trouble = worst(row.changes.map(pedalTrouble))
            if (onlyTrouble && !trouble) return null
            return (
              <div key={row.at} className={`score-step ${trouble} ${playingStep === row.at ? 'is-current' : ''}`}>
                <span className="score-step-label">{row.label}</span>
                <span className="score-step-body"><StepChanges changes={row.changes} /></span>
                <button className="btn btn-sm btn-ghost" onClick={() => onTry(row.setting)} title={tryTitle}>{tryWord}</button>
              </div>
            )
          })}
          {pedals.steps.length === 1
            ? <p className="muted">No pedal changes: one setting serves the whole part.</p>
            : <p className="muted score-footnote">The time beside each pedal runs from the last note on that string to the first note that needs the new position.</p>}
        </section>
      )}

      {levers && !onPart && (
        <section className="score-section">
          <div className="score-section-head">
            <h3 className="label">Levers</h3>
            {levers.steps.length > 9 && levers.flips.some(flip => leverTrouble(flip)) && (
              <label className="check">
                <input type="checkbox" checked={onlyTrouble} onChange={e => setOnlyTrouble(e.target.checked)} />
                Only what needs attention
              </label>
            )}
          </div>
          <div className="score-step">
            <span className="score-step-label">Start</span>
            <span className="score-step-body note-text">{leversText(levers.steps[0].levers)}</span>
            <button className="btn btn-sm btn-ghost" onClick={() => onTryLevers(levers.steps[0].levers)} title={tryTitle}>{tryWord}</button>
          </div>
          {foldRepeatedSteps(levers.steps.slice(1)).map(row => {
            if (Array.isArray(row)) {
              if (onlyTrouble) return null
              const count = row.reduce((sum, step) => sum + step.flips.length, 0)
              return (
                <div key={row[0].at} className="score-step">
                  <span className="score-step-label">{describeRun(row)}</span>
                  <span className="score-step-body muted">{count === 1 ? 'The same lever change as before' : `The same ${count} lever changes as before`}</span>
                  <button className="btn btn-sm btn-ghost" onClick={() => onTryLevers(row[row.length - 1].levers)} title={tryTitle}>{tryWord}</button>
                </div>
              )
            }
            const trouble = worst(row.flips.map(leverTrouble))
            if (onlyTrouble && !trouble) return null
            return (
              <div key={row.at} className={`score-step ${trouble} ${playingStep === row.at ? 'is-current' : ''}`}>
                <span className="score-step-label">{row.label}</span>
                <span className="score-step-body"><StepFlips flips={row.flips} /></span>
                <button className="btn btn-sm btn-ghost" onClick={() => onTryLevers(row.levers)} title={tryTitle}>{tryWord}</button>
              </div>
            )
          })}
          {levers.steps.length === 1
            ? <p className="muted">No lever changes: the levers stay as they start.</p>
            : <p className="muted score-footnote">The time beside each lever is what the left hand has free for it, shared with any other levers waiting.</p>}
        </section>
      )}

      {levers && (
        <section className="score-section">
          <h3 className="label">On other tunings</h3>
          <p className="muted">
            The same part on each of the usual tunings. A harp stays in the tuning its player keeps it in (retuning means
            every string), so if you are writing for someone, ask which they use; if the choice is yours, fewer lever
            changes is better, and say in the part which tuning you mean.
          </p>
          <table className="tunings" aria-label="The same part on each tuning">
            <thead>
              <tr>
                <th scope="col">Tuned in</th>
                <th scope="col">Lever changes</th>
                <th scope="col">Trouble</th>
                <th scope="col"><span className="visually-hidden">Retune the harp</span></th>
              </tr>
            </thead>
            <tbody>
              {tunings.map(({ preset, flips, problems: bad, warnings: awkward }) => {
                const current = tuningsEqual(preset.open, tuning)
                return (
                  <tr key={preset.id} className={current ? 'is-current' : ''}>
                    <th scope="row" className="note-text">{preset.name}</th>
                    <td>{flips}</td>
                    <td>
                      {bad > 0
                        ? <span className="status status-bad">{bad} with no time</span>
                        : awkward > 0
                          ? <span className="status status-warn">{awkward} hurried</span>
                          : <span className="status status-good">None</span>}
                    </td>
                    <td>
                      {current
                        ? <span className="muted">This harp</span>
                        : <button
                            className="btn btn-sm btn-ghost"
                            aria-label={`Tune the harp to ${preset.name}`}
                            onClick={() => onTuningChange(preset.open, analyseLeverPart(part, preset.open, pace.options).steps[0]?.levers)}
                          >
                            Tune to this
                          </button>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}

      {respellings.length > 0 && (
        <section className="score-section">
          <h3 className="label">Better written on another string</h3>
          <p className="muted">Harpists read the string to pluck, so writing these as they are played saves pedal changes.</p>
          <ul className="respellings">
            {respellings.slice(0, 40).map(([where, written, playAs]) => (
              <li key={where + written + playAs}>
                <span className="muted">{where}</span>
                <span className="note-text">{written === 'a double accidental' ? 'double accidental' : written} → <strong>{playAs}</strong></span>
              </li>
            ))}
          </ul>
          {respellings.length > 40 && <p className="muted">And {respellings.length - 40} more: the marked part has them all.</p>}
        </section>
      )}

      {!onPart && renderIssues(['note'])}
    </div>
  )
}

export default ScorePanel
