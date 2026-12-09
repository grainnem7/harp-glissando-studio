import { useCallback, useMemo, useState } from 'react'
import './panels.css'
import NotePicker from './NotePicker'
import {
  Allowed,
  ROOT_NAMES,
  Setting,
  assessPedalChange,
  describeChanges,
  noteName,
  pedalChanges,
  smallestConflict,
  solveForNotes,
  spellPitchClass,
  stringsFor
} from '../theory/harp'
import { MidiState, midiSupported, useMidiNotes } from '../hooks/useMidiNotes'

/** The notes last chosen here, kept while the panel is away. */
const remembered: { selected: number[] } = { selected: [] }

interface CheckerPanelProps {
  mode: 'pedal' | 'lever'
  allowed: Allowed
  current: Setting
  onApply: (setting: Setting) => void
  /** Add a step to the chart with this setting, remembering the notes the passage uses. */
  onAddToPlan: (setting: Setting, notes: number[]) => void
}

const MIDI_MESSAGE: Record<MidiState, string> = {
  off: '',
  waiting: 'Waiting for permission to use MIDI…',
  listening: 'Listening: play the notes of the passage on your keyboard.',
  'no-device': 'No MIDI keyboard found. Connect one and it will be picked up.',
  blocked: 'This browser did not allow MIDI.'
}

/** How to write each wanted note in a given setting: which string plays it. */
const spellings = (notes: number[], setting: Setting) =>
  notes.map(pc => stringsFor(pc, setting).map(l => noteName(l, setting[l])).join(' or ')).join(', ')

function CheckerPanel({ mode, allowed, current, onApply, onAddToPlan }: CheckerPanelProps) {
  // The notes chosen are kept while the composer visits other tabs or the window changes shape
  const [selected, setSelectedState] = useState<number[]>(remembered.selected)
  const setSelected: typeof setSelectedState = value => {
    setSelectedState(current => {
      const next = typeof value === 'function' ? value(current) : value
      remembered.selected = next
      return next
    })
  }
  const [midiOn, setMidiOn] = useState(false)
  const addNote = useCallback((pc: number) => {
    setSelected(list => (list.includes(pc) ? list : [...list, pc].sort((a, b) => a - b)))
  }, [])
  const midi = useMidiNotes(midiOn, addNote)

  const missing = selected.filter(pc => stringsFor(pc, current).length === 0)
  const fixes = useMemo(
    () => (selected.some(pc => stringsFor(pc, current).length === 0)
      ? solveForNotes(selected, { allowed, from: current }).slice(0, 3)
      : []),
    [selected, allowed, current]
  )
  const conflict = missing.length > 0 && fixes.length === 0 ? smallestConflict(selected, allowed) : null
  const names = (pcs: number[]) => pcs.map(pc => ROOT_NAMES[pc]).join(', ')
  const thing = mode === 'pedal' ? 'pedals' : 'levers'

  return (
    <div className="panel">
      <header className="panel-head">
        <p className="panel-intro">
          Choose the notes a passage uses, in any octave, to see whether the harp can play them all as it is set, how to
          spell them, and the smallest change if it cannot.
        </p>
      </header>

      <NotePicker selected={selected} onChange={setSelected} label="Notes in the passage" />

      <div className="panel-actions">
        {midiSupported() && (
          <button className="btn btn-sm" aria-pressed={midiOn} onClick={() => setMidiOn(on => !on)} title="Enter the notes by playing them on a MIDI keyboard">
            {midiOn ? 'Stop MIDI input' : 'Play them in (MIDI)'}
          </button>
        )}
        <button className="btn btn-sm btn-ghost" onClick={() => setSelected([])} disabled={selected.length === 0}>Clear</button>
        {midiOn && <span className="muted" role="status">{MIDI_MESSAGE[midi]}</span>}
      </div>

      <div className="checker-status" aria-live="polite">
        {selected.length === 0 && <p className="muted">No notes chosen yet.</p>}

        {selected.length > 0 && missing.length === 0 && (
          <>
            <div className="callout callout-good">
              <strong>All playable as the harp is set now.</strong>
              Write them as <span className="note-text">{spellings(selected, current)}</span>.
            </div>
            <div className="panel-actions">
              <button className="btn btn-sm" onClick={() => onAddToPlan(current, selected)} title="Add this setting to the chart, remembering these notes">
                Add to chart
              </button>
            </div>
          </>
        )}

        {missing.length > 0 && fixes.length > 0 && (
          <>
            <div className="callout callout-warn">
              <strong>Playable, but not as the harp is set now.</strong>{' '}
              <span className="note-text">{missing.map(pc => spellPitchClass(pc)).join(', ')}</span> {missing.length === 1 ? 'is' : 'are'} missing.
              The smallest changes that give every note, and how to spell the notes then (two notes cannot share a
              string, so one of a pair such as C and C♯ is written on the string next door):
            </div>
            <ul className="results">
              {fixes.map(fix => {
                const assessment = assessPedalChange(pedalChanges(current, fix.setting))
                return (
                  <li key={describeChanges(mode, current, fix.setting) + spellings(selected, fix.setting)} className="result">
                    <div className="result-text">
                      <strong className="note-text">{describeChanges(mode, current, fix.setting)}</strong>
                      <span className="result-notes">Then write <span className="note-text">{spellings(selected, fix.setting)}</span></span>
                      {mode === 'pedal' && assessment.difficulty !== 'easy' && <span className="step-advice">{assessment.advice}</span>}
                    </div>
                    <div className="result-actions">
                      <button className="btn btn-sm" onClick={() => onApply(fix.setting)}>Use</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => onAddToPlan(fix.setting, selected)}>Add to chart</button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {missing.length > 0 && fixes.length === 0 && (
          <div className="callout callout-bad">
            <strong>{mode === 'pedal' ? 'These notes can never all be available at once.' : 'These notes cannot all be had in the same octave.'}</strong>{' '}
            {mode === 'pedal'
              ? 'A harp has seven strings to the octave, each flat, natural or sharp, and a pedal moves every octave together.'
              : 'Each string of this harp is either as tuned or a semitone higher. In different octaves they can be had, because each string has its own lever: set that lever on the one string.'}
            {conflict && conflict.length < selected.length && <> The clash is between {names(conflict)}.</>}
            {' '}Split the passage where the {thing} can change, and check each part on its own.
          </div>
        )}
      </div>
    </div>
  )
}

export default CheckerPanel
