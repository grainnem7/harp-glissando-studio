import { useMemo, useState } from 'react'
import './panels.css'
import PedalGlyph from './PedalGlyph'
import {
  Allowed,
  FoundSetting,
  LETTERS,
  PITCH_SET_TYPES,
  Setting,
  findSettings,
  ROOT_NAMES,
  describeChanges,
  noteName,
  pitchClass,
  pitchSet,
  pitchSetType,
  settingToText,
  spellPitchClass
} from '../theory/harp'

/** What was last chosen here, kept while the panel is away. */
const remembered = { root: 0, typeId: 'major' }

interface FinderPanelProps {
  mode: 'pedal' | 'lever'
  allowed: Allowed
  /** The harp's current setting; results needing the fewest changes from it come first. */
  current: Setting
  onApply: (setting: Setting) => void
  onAddToPlan: (setting: Setting) => void
}

/** The notes of a setting in string order starting from the root, spelled as the strings are. */
function spelledFrom(root: number, setting: Setting): string {
  const start = LETTERS.findIndex(l => pitchClass(l, setting[l]) === root)
  const order = start < 0 ? LETTERS : [...LETTERS.slice(start), ...LETTERS.slice(0, start)]
  return order.map(l => noteName(l, setting[l])).join(' ')
}

const SHOWN = 4

function FinderPanel({ mode, allowed, current, onApply, onAddToPlan }: FinderPanelProps) {
  // What was chosen is kept while the composer visits other tabs or the window changes shape
  const [root, setRootState] = useState(remembered.root)
  const [typeId, setTypeState] = useState(remembered.typeId)
  const setRoot = (value: number) => {
    remembered.root = value
    setRootState(value)
  }
  const setTypeId = (value: string) => {
    remembered.typeId = value
    setTypeState(value)
  }
  const [showAll, setShowAll] = useState(false)
  const type = pitchSetType(typeId)!

  const { exact, near } = useMemo(
    () => findSettings(pitchSet(root, type), { allowed, from: current }),
    [root, type, allowed, current]
  )
  const results = exact.length > 0 ? exact : near
  const visible = showAll ? results : results.slice(0, SHOWN)
  const what = `${spellPitchClass(root, results[0]?.setting)} ${type.name.toLowerCase()}`
  const thing = mode === 'pedal' ? 'pedal setting' : 'lever setting in this tuning'

  const renderResult = (found: FoundSetting) => (
    <li key={settingToText(found.setting)} className="result">
      <div className="result-main">
        {mode === 'pedal' && <PedalGlyph setting={found.setting} unit={8} />}
        <div className="result-text">
          {mode === 'pedal' && <code className="note-text">{settingToText(found.setting)}</code>}
          <span className="note-text result-notes">{spelledFrom(root, found.setting)}</span>
        </div>
      </div>
      <div className="result-foot">
        <div className="result-meta">
          <span className={`status ${found.moves === 0 ? 'status-good' : ''}`}>
            <span className="note-text">{describeChanges(mode, current, found.setting)}</span>
          </span>
          {found.extras.length > 0 && (
            <span className="status status-warn">
              also sounds <span className="note-text">{found.extras.map(pc => spellPitchClass(pc, found.setting)).join(', ')}</span>
            </span>
          )}
        </div>
        <div className="result-actions">
          <button className="btn btn-sm" onClick={() => onApply(found.setting)} disabled={found.moves === 0}>Use</button>
          <button className="btn btn-sm btn-ghost" onClick={() => onAddToPlan(found.setting)}>Add to chart</button>
        </div>
      </div>
    </li>
  )

  return (
    <div className="panel">
      <header className="panel-head">
        <p className="panel-intro">
          Choose a scale or chord to see how to set the harp for it. A glissando then sounds that harmony and nothing else.
        </p>
        <div className="finder-pickers">
          <select
            className="field"
            value={root}
            onChange={e => {
              setRoot(Number(e.target.value))
              setShowAll(false)
            }}
            aria-label="Root note"
          >
            {ROOT_NAMES.map((name, pc) => <option key={pc} value={pc}>{name}</option>)}
          </select>
          <select
            className="field"
            value={typeId}
            onChange={e => {
              setTypeId(e.target.value)
              setShowAll(false)
            }}
            aria-label="Scale or chord"
          >
            {(['Scales', 'Chords'] as const).map(group => (
              <optgroup key={group} label={group}>
                {PITCH_SET_TYPES.filter(t => t.group === group).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      </header>

      {results.length === 0 && (
        <div className="callout callout-bad">
          {what} cannot be set on this harp as it is tuned: two of its notes would need the same string, or one of them lies outside what the levers reach. Another tuning may have it.
        </div>
      )}

      {exact.length > 0 && (
        <p className="result-summary">
          <strong>{exact.length === 1 ? `One ${thing}` : `${exact.length} ${thing}s`}</strong> {exact.length === 1 ? 'sounds' : 'sound'} exactly {what}.
          {exact.length > 1 && ' They sound the same notes on different strings (B major and C♭ major, say, are one sound); the one needing fewest changes from the harp as it is now comes first.'}
        </p>
      )}

      {exact.length === 0 && near.length > 0 && (
        <div className="callout callout-warn">
          No {thing} sounds only {what}: with seven strings to the octave, every string has to land on one of its notes, and here they cannot all do so.
          The closest settings are below. For a clean glissando, consider a nearby chord instead.
        </div>
      )}

      <ul className="results">{visible.map(renderResult)}</ul>

      {results.length > SHOWN && (
        <button className="btn btn-sm btn-ghost" onClick={() => setShowAll(v => !v)}>
          {showAll ? 'Show fewer' : `Show all ${results.length}`}
        </button>
      )}
    </div>
  )
}

export default FinderPanel
