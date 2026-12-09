import { ReactNode, useEffect, useRef, useState } from 'react'
import './panels.css'
import PedalGlyph from './PedalGlyph'
import NotePicker from './NotePicker'
import { LeverStaff } from './Staff'
import { useKeySignature } from '../hooks/useKeySignature'
import { nameLeverSetting } from '../theory/leverPicture'
import { LeverHarpString } from '../types'
import { LeverStep, PedalStep, Piece, PieceSummary, StepTiming, newId, shareLink } from '../state/piece'
import {
  Difficulty,
  PedalChange,
  Setting,
  assessPedalChange,
  noteName,
  pedalChanges,
  planPedals,
  settingToText,
  settingsEqual,
  spellPitchClass,
  stringsFor,
  totalPedalMoves
} from '../theory/harp'
import { OpenTuning, leverChanges, matchTuning } from '../theory/levers'
import { copyText } from '../export/pedalDiagram'
import { useFlash } from '../hooks/useFlash'

type UpdatePiece = (change: (piece: Piece) => Piece, tag?: string) => void

const STATUS: Record<Difficulty, string> = {
  none: 'status',
  easy: 'status status-good',
  moderate: 'status status-warn',
  hard: 'status status-bad'
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

// ----------------------------------------------------------------- Pieces menu

export interface PieceActions {
  list: () => PieceSummary[]
  open: (id: string) => void
  create: () => void
  duplicate: () => void
  remove: () => void
}

function PiecesMenu({ current, actions }: { current: Piece; actions: PieceActions }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const others = open ? actions.list().filter(p => p.id !== current.id) : []
  const run = (action: () => void) => () => {
    setOpen(false)
    action()
  }

  return (
    <div className="menu" ref={ref}>
      <button className="btn btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        Pieces
        <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M0.5 0.5 4 4l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {others.length > 0 && <div className="label menu-heading">Open</div>}
          {others.map(piece => (
            <button key={piece.id} role="menuitem" className="menu-item" onClick={run(() => actions.open(piece.id))}>
              <span className="menu-item-title">{piece.title || 'Untitled piece'}</span>
              <span className="muted">{piece.steps} {piece.steps === 1 ? 'step' : 'steps'}</span>
            </button>
          ))}
          {others.length > 0 && <div className="menu-rule" />}
          <button role="menuitem" className="menu-item" onClick={run(actions.create)}>New piece</button>
          <button role="menuitem" className="menu-item" onClick={run(actions.duplicate)}>Duplicate this piece</button>
          <button
            role="menuitem"
            className="menu-item menu-item-danger"
            onClick={run(() => {
              if (window.confirm(`Delete "${current.title || 'Untitled piece'}" and its charts? This cannot be undone.`)) actions.remove()
            })}
          >
            Delete this piece
          </button>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Shared

interface PlanHeaderProps {
  kind: 'pedal' | 'lever'
  piece: Piece
  update: UpdatePiece
  pieces: PieceActions
  count: number
  onAdd: () => void
  chartText: () => string
  children?: ReactNode
}

function PlanHeader({ kind, piece, update, pieces, count, onAdd, chartText, children }: PlanHeaderProps) {
  const [flash, setFlash] = useFlash()

  return (
    <header className="panel-head">
      <div className="plan-title-row">
        <input
          className="field field-quiet plan-title note-text"
          value={piece.title}
          onChange={e => update(p => ({ ...p, title: e.target.value }), 'title')}
          placeholder="Untitled piece"
          aria-label="Title of the piece"
          maxLength={120}
        />
        <PiecesMenu current={piece} actions={pieces} />
      </div>
      <div className="panel-actions">
        <button className="btn btn-primary btn-sm" onClick={onAdd} title={`Add the harp's current ${kind} setting as the next step`}>
          Add current setting
        </button>
        {children}
        <span className="panel-actions-end">
          <button
            className="btn btn-sm btn-ghost"
            disabled={count === 0}
            onClick={async () => setFlash((await copyText(chartText())) ? 'Chart copied as text' : 'Could not copy')}
            title={`Copy the whole ${kind} chart as text`}
          >
            Copy
          </button>
          <button
            className="btn btn-sm btn-ghost"
            disabled={count === 0}
            onClick={async () => setFlash((await copyText(shareLink(piece))) ? 'Link copied' : 'Could not copy')}
            title="Copy a link that opens this piece's charts"
          >
            Link
          </button>
          <button className="btn btn-sm btn-ghost" disabled={count === 0} onClick={() => window.print()} title="Print the chart, or save it as a PDF">
            Print
          </button>
        </span>
      </div>
      <span className="flash" role="status">{flash}</span>
    </header>
  )
}

/** What the checked score found about the time for this change, in place of a guess from the number of pedals. */
function FromScore({ timing, thing }: { timing: StepTiming; thing: 'pedal' | 'lever' }) {
  const time = timing.seconds === null ? '' : timing.seconds >= 10 ? `${Math.round(timing.seconds)} s` : `${Number(timing.seconds.toFixed(2))} s`
  if (timing.verdict === 'impossible') {
    return <span className="status status-bad">no time for this at the written tempo{time && ` (${time})`}: see the Score tab</span>
  }
  if (timing.verdict === 'tight') return <span className="status status-warn">hurried at the written tempo{time && `: ${time}`}</span>
  return <span className="status status-good">{time ? `${time} for the ${thing} at the written tempo` : 'time to spare'}</span>
}

const EmptyPlan = ({ kind }: { kind: 'pedal' | 'lever' }) => (
  <div className="empty">
    <p className="empty-title">Keep track of the {kind}s as you write</p>
    <ol className="empty-steps">
      <li>Set the harp for the opening of your piece, then choose <strong>Add current setting</strong>.</li>
      <li>Whenever the music needs different notes, change the {kind}s and add another step.</li>
      <li>The chart shows what the harpist has to move between steps, and warns when it is too much at once.</li>
    </ol>
    {kind === 'pedal' ? (
      <p className="muted">
        Already written the part? Open it in <strong>Score</strong> and the pedalling is worked out for you. Or list the
        notes each passage uses (in <strong>Check</strong>, choose <em>Add to chart</em>) and let Harp Lab plan the pedals.
      </p>
    ) : (
      <p className="muted">
        Already written the part? Open it in <strong>Score</strong>: every lever change is found for you, and the same
        part is tried on each of the usual tunings.
      </p>
    )}
  </div>
)

interface StepProps {
  index: number
  count: number
  label: string
  isCurrent: boolean
  onLabel: (label: string) => void
  onLoad: () => void
  onReplace: () => void
  onMove: (delta: number) => void
  onDelete: () => void
  /** What has to be done to get here from the step before. */
  change?: ReactNode
  children: ReactNode
}

/**
 * One step of a chart. Steps hang from a line down the left, like cues; what
 * has to change sits on the line between two steps, because that is when the
 * harpist does it.
 */
function Step({ index, count, label, isCurrent, onLabel, onLoad, onReplace, onMove, onDelete, change, children }: StepProps) {
  return (
    <li className={`step ${isCurrent ? 'is-current' : ''}`}>
      {change && <div className="step-change">{change}</div>}
      <div className="step-body">
        <span className="step-marker" aria-hidden="true">{index + 1}</span>
        <div className="step-head">
          <input
            className="field field-quiet step-label"
            value={label}
            onChange={e => onLabel(e.target.value)}
            placeholder={index === 0 ? 'Start' : 'Bar or rehearsal mark'}
            aria-label={`Where step ${index + 1} happens`}
            maxLength={60}
          />
          {isCurrent && <span className="step-now" title="The harp is set to this step">on the harp</span>}
          <div className="step-tools">
            {!isCurrent && <button className="btn btn-sm" onClick={onLoad} title="Set the harp to this step">Load</button>}
            {!isCurrent && (
              <button className="btn btn-sm btn-ghost" onClick={onReplace} title="Replace this step with the harp's current setting">
                Replace
              </button>
            )}
            <button className="btn btn-sm btn-ghost btn-icon" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move earlier" title="Move earlier">↑</button>
            <button className="btn btn-sm btn-ghost btn-icon" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move later" title="Move later">↓</button>
            <button className="btn btn-sm btn-ghost btn-icon" onClick={onDelete} aria-label="Delete this step" title="Delete this step">×</button>
          </div>
        </div>
        {children}
      </div>
    </li>
  )
}

/** The pedals that move, grouped by foot, each highlighted as a player would mark it. */
function PedalMoves({ changes }: { changes: PedalChange[] }) {
  const foot = (name: 'left' | 'right') => changes.filter(c => c.foot === name)
  return (
    <span className="moves">
      {(['left', 'right'] as const).map(name => foot(name).length > 0 && (
        <span key={name} className="moves-foot">
          <span className="label">{name === 'left' ? 'L' : 'R'}</span>
          {foot(name).map(c => <span key={c.letter} className="mark note-text">{noteName(c.letter, c.to, true)}</span>)}
        </span>
      ))}
    </span>
  )
}

// ------------------------------------------------------------------ Pedal harp

interface PedalPlanProps {
  piece: Piece
  update: UpdatePiece
  pieces: PieceActions
  current: Setting
  onLoad: (setting: Setting) => void
}

export function PedalPlan({ piece, update, pieces, current, onLoad }: PedalPlanProps) {
  const steps = piece.pedalSteps
  const [editingNotes, setEditingNotes] = useState<string | null>(null)
  const [planNote, setPlanNote] = useFlash(6000)
  const setSteps = (change: (steps: PedalStep[]) => PedalStep[], tag?: string) =>
    update(p => ({ ...p, pedalSteps: change(p.pedalSteps) }), tag)
  const patch = (id: string, values: Partial<PedalStep>, tag?: string) =>
    setSteps(list => list.map(step => (step.id === id ? { ...step, ...values } : step)), tag)

  const withNotes = steps.filter(step => step.notes.length > 0).length

  const planForMe = () => {
    const before = totalPedalMoves(steps.map(s => s.pedals))
    const plan = planPedals(steps.map(step => ({ required: step.notes, current: step.pedals })))
    if (!plan) {
      setPlanNote('A passage lists notes that cannot all be available at once. Split it into two steps.')
      return
    }
    const after = totalPedalMoves(plan)
    const unchanged = plan.every((setting, i) => settingsEqual(setting, steps[i].pedals))
    setSteps(list => list.map((step, i) => ({ ...step, pedals: plan[i] })))
    setPlanNote(
      unchanged
        ? 'This is already the least pedalling these passages allow.'
        : `Pedals planned: ${after} pedal ${after === 1 ? 'change' : 'changes'} in all${before > after ? `, down from ${before}` : ''}. Undo brings the old chart back.`
    )
  }

  const chartText = () => [
    `${piece.title || 'Untitled piece'}: harp pedal chart`,
    ...steps.map((step, i) => {
      const label = step.label || (i === 0 ? 'Start' : `Step ${i + 1}`)
      if (i === 0) return `${label}: ${settingToText(step.pedals)}`
      const changes = pedalChanges(steps[i - 1].pedals, step.pedals)
      return `${label}: ${changes.length ? changes.map(c => noteName(c.letter, c.to, true)).join(' ') : 'no change'}   (${settingToText(step.pedals)})`
    })
  ].join('\n')

  return (
    <div className="panel">
      <PlanHeader
        kind="pedal"
        piece={piece}
        update={update}
        pieces={pieces}
        count={steps.length}
        onAdd={() => setSteps(list => [...list, { id: newId(), label: list.length === 0 ? 'Start' : '', pedals: { ...current }, notes: [] }])}
        chartText={chartText}
      >
        {steps.length > 1 && (
          <button
            className="btn btn-sm"
            onClick={planForMe}
            disabled={withNotes === 0}
            title={withNotes === 0
              ? 'List the notes each passage uses (Notes, on a step) and Harp Lab can choose the pedalling'
              : 'Choose the setting for every step that needs the fewest pedal changes over the whole piece'}
          >
            Plan pedals for me
          </button>
        )}
      </PlanHeader>

      {planNote && <p className="callout callout-good" role="status">{planNote}</p>}

      {steps.length === 0 ? <EmptyPlan kind="pedal" /> : (
        <ol className="steps">
          {steps.map((step, i) => {
            const changes = i === 0 ? [] : pedalChanges(steps[i - 1].pedals, step.pedals)
            const assessment = assessPedalChange(changes)
            const missing = step.notes.filter(pc => stringsFor(pc, step.pedals).length === 0)
            return (
              <Step
                key={step.id}
                index={i}
                count={steps.length}
                label={step.label}
                isCurrent={settingsEqual(step.pedals, current)}
                onLabel={label => patch(step.id, { label }, `label-${step.id}`)}
                onLoad={() => onLoad(step.pedals)}
                onReplace={() => patch(step.id, { pedals: { ...current }, timing: undefined })}
                onMove={delta => setSteps(list => move(list, i, delta))}
                onDelete={() => setSteps(list => list.filter(s => s.id !== step.id))}
                change={i > 0 && (
                  changes.length === 0
                    ? <span className="status">No pedal changes</span>
                    : <>
                        <PedalMoves changes={changes} />
                        {step.timing ? <FromScore timing={step.timing} thing="pedal" /> : (
                          <>
                            <span className={STATUS[assessment.difficulty]}>
                              {assessment.difficulty === 'easy' ? 'easy' : assessment.difficulty === 'moderate' ? 'needs a moment' : 'needs time'}
                            </span>
                            {assessment.difficulty !== 'easy' && <p className="step-advice">{assessment.advice}</p>}
                          </>
                        )}
                      </>
                )}
              >
                <div className="step-setting">
                  <PedalGlyph setting={step.pedals} unit={8} highlight={changes.map(c => c.letter)} />
                  <code className="note-text">{settingToText(step.pedals)}</code>
                </div>

                <div className="step-notes">
                  <button
                    className="step-notes-toggle"
                    aria-expanded={editingNotes === step.id}
                    onClick={() => setEditingNotes(id => (id === step.id ? null : step.id))}
                    title="The notes this passage uses. With these listed, Harp Lab can check the setting and plan the pedals."
                  >
                    {step.notes.length === 0
                      ? <span className="muted">+ List the notes used here</span>
                      : <><span className="label">Notes</span><span className="note-text">{step.notes.map(pc => spellPitchClass(pc, step.pedals)).join(' ')}</span></>}
                  </button>
                  {missing.length > 0 && (
                    <span className="status status-bad">
                      {missing.map(pc => spellPitchClass(pc)).join(', ')} not available in this setting
                    </span>
                  )}
                  {editingNotes === step.id && (
                    <NotePicker
                      small
                      selected={step.notes}
                      onChange={notes => patch(step.id, { notes }, `notes-${step.id}`)}
                      label={`Notes used in step ${i + 1}`}
                    />
                  )}
                </div>
              </Step>
            )
          })}
        </ol>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Lever harp

interface LeverPlanProps {
  piece: Piece
  update: UpdatePiece
  pieces: PieceActions
  strings: LeverHarpString[]
  tuning: OpenTuning
  onLoad: (levers: boolean[]) => void
}

const sameLevers = (a: boolean[], b: boolean[]) => a.length === b.length && a.every((v, i) => v === Boolean(b[i]))

export function LeverPlan({ piece, update, pieces, strings, tuning, onLoad }: LeverPlanProps) {
  const steps = piece.leverSteps
  const current = strings.map(s => s.leverEngaged)
  const setSteps = (change: (steps: LeverStep[]) => LeverStep[], tag?: string) =>
    update(p => ({ ...p, leverSteps: change(p.leverSteps) }), tag)
  const patch = (id: string, values: Partial<LeverStep>, tag?: string) =>
    setSteps(list => list.map(step => (step.id === id ? { ...step, ...values } : step)), tag)

  const [keySignature] = useKeySignature()
  const describe = (levers: boolean[]): string =>
    nameLeverSetting(strings.map((s, i) => ({ ...s, leverEngaged: Boolean(levers[i]) })), tuning)

  // The setting as it is written: the key signature, then only the notes whose
  // levers are up. A lever that moves at this step is a diamond, as harpists write it.
  const renderStave = (pattern: boolean[], previous: boolean[] | null) => {
    const set = strings.map((s, i) => ({ ...s, leverEngaged: Boolean(pattern[i]) }))
    const changed = previous ? set.filter((_, i) => Boolean(previous[i]) !== Boolean(pattern[i])) : []
    return (
      <div className="step-stave score">
        <LeverStaff strings={set} small changed={changed.map(s => s.stringIndex)} signature={keySignature} />
      </div>
    )
  }

  const changeParts = (from: boolean[], to: boolean[]) =>
    leverChanges(strings, from, to).changes.map(change => {
      const arrow = change.direction === 'up' ? '↑' : '↓'
      return change.allOctaves
        ? `${change.letter} ${arrow} every octave`
        : `${change.octaves.map(o => `${change.letter}${o}`).join(' ')} ${arrow}`
    })

  const chartText = () => [
    `${piece.title || 'Untitled piece'}: lever harp chart (tuned in ${matchTuning(tuning)?.name ?? 'a custom tuning'})`,
    ...steps.map((step, i) => {
      const label = step.label || (i === 0 ? 'Start' : `Step ${i + 1}`)
      if (i === 0) return `${label}: ${describe(step.levers)}`
      return `${label}: ${changeParts(steps[i - 1].levers, step.levers).join(' · ') || 'no change'}   (${describe(step.levers)})`
    })
  ].join('\n')

  return (
    <div className="panel">
      <PlanHeader
        kind="lever"
        piece={piece}
        update={update}
        pieces={pieces}
        count={steps.length}
        onAdd={() => setSteps(list => [...list, { id: newId(), label: list.length === 0 ? 'Start' : '', levers: current }])}
        chartText={chartText}
      />

      {steps.length === 0 ? <EmptyPlan kind="lever" /> : (
        <ol className="steps">
          {steps.map((step, i) => {
            const summary = i === 0 ? null : leverChanges(strings, steps[i - 1].levers, step.levers)
            return (
              <Step
                key={step.id}
                index={i}
                count={steps.length}
                label={step.label}
                isCurrent={sameLevers(current, step.levers)}
                onLabel={label => patch(step.id, { label }, `label-${step.id}`)}
                onLoad={() => onLoad(step.levers)}
                onReplace={() => patch(step.id, { levers: current, timing: undefined })}
                onMove={delta => setSteps(list => move(list, i, delta))}
                onDelete={() => setSteps(list => list.filter(s => s.id !== step.id))}
                change={summary && (
                  summary.flips === 0
                    ? <span className="status">No lever changes</span>
                    : <>
                        <span className="moves">
                          {changeParts(steps[i - 1].levers, step.levers).map(part => <span key={part} className="mark note-text">{part}</span>)}
                        </span>
                        <span className={STATUS[summary.difficulty]}>
                          {summary.flips} {summary.flips === 1 ? 'lever' : 'levers'}
                        </span>
                        {step.timing ? <FromScore timing={step.timing} thing="lever" /> : <p className="step-advice">{summary.advice}</p>}
                      </>
                )}
              >
                <div className="step-setting">
                  <strong className="note-text">{describe(step.levers)}</strong>
                </div>
                {renderStave(step.levers, i === 0 ? null : steps[i - 1].levers)}
              </Step>
            )
          })}
        </ol>
      )}
    </div>
  )
}
