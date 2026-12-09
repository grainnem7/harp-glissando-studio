import { useState } from 'react'
import './boards.css'
import { LeverRangeStaff } from './Staff'
import { useKeySignature } from '../hooks/useKeySignature'
import { leverPicture, nameLeverSetting } from '../theory/leverPicture'
import { LeverHarpString } from '../types'
import { ACCIDENTAL_SYMBOL, LETTERS, Letter, noteName, settingsEqual } from '../theory/harp'
import {
  LEVER_TUNINGS,
  OpenTuning,
  availableKeys,
  currentKey,
  letterLeverState,
  leverAccidental,
  leversForSetting,
  matchTuning
} from '../theory/levers'

interface LeverDeckProps {
  strings: LeverHarpString[]
  tuning: OpenTuning
  onTuningChange: (tuning: OpenTuning) => void
  onSetLevers: (levers: boolean[]) => void
  onToggleString: (stringIndex: number) => void
}

/** How the lever harp is tuned, the key its levers give, and every string on a strip of manuscript. */
export function LeverDeck({ strings, tuning, onTuningChange, onSetLevers, onToggleString }: LeverDeckProps) {
  const preset = matchTuning(tuning)
  const [editingCustom, setEditingCustom] = useState(false)
  const [keySignature, setKeySignature] = useKeySignature()
  const showCustom = editingCustom || !preset
  const keys = availableKeys(tuning)

  const { general, raised } = leverPicture(strings)
  /** Flip a note's levers in every octave: up if most are down, down if most are up. */
  const flipLetter = (letter: Letter) => {
    const up = !raised.includes(letter)
    onSetLevers(strings.map(s => (s.baseNote[0] === letter ? up : s.leverEngaged)))
  }
  // The key the harp is in, whether or not a string or two is set apart from it
  const key = keys.find(k => settingsEqual(k.setting, general))

  return (
    <div className="deck deck-lever on-instrument">
      <div className="lever-controls">
        <div className="lever-row">
          <span className="label" id="tuning-label">Tuned in</span>
          <div className="segmented" role="group" aria-labelledby="tuning-label">
            {LEVER_TUNINGS.map(t => (
              <button
                key={t.id}
                className="note-text"
                aria-pressed={!showCustom && preset?.id === t.id}
                title={`${t.name}. ${t.hint}`}
                onClick={() => {
                  setEditingCustom(false)
                  onTuningChange(t.open)
                }}
              >
                {t.name.replace(' major', '')}
              </button>
            ))}
            <button aria-pressed={showCustom} title="Choose which strings are tuned flat" onClick={() => setEditingCustom(true)}>
              Custom
            </button>
          </div>
        </div>

        {showCustom && (
          <div className="lever-row">
            <span className="label" id="open-label">Open strings</span>
            <div className="letter-toggles" role="group" aria-labelledby="open-label">
              {LETTERS.map(letter => (
                <button
                  key={letter}
                  className="letter-toggle note-text"
                  aria-pressed={tuning[letter] === 'flat'}
                  aria-label={`${letter} strings tuned ${tuning[letter]}`}
                  title={`${letter} strings: tuned ${tuning[letter]}. Click to change`}
                  onClick={() => onTuningChange({ ...tuning, [letter]: tuning[letter] === 'flat' ? 'natural' : 'flat' })}
                >
                  {noteName(letter, tuning[letter], true)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="lever-row">
          <span className="label" id="key-label">Key</span>
          {keys.length > 0 ? (
            <div className="key-chips" role="group" aria-labelledby="key-label">
              {keys.map(k => (
                <button
                  key={k.fifths}
                  className="key-chip"
                  aria-pressed={key?.fifths === k.fifths}
                  aria-label={`${k.major}, ${k.minor}`}
                  title={k.raised.length === 0 ? `${k.major}: no levers up` : `${k.major}: levers up on ${k.raised.join(', ')}`}
                  onClick={() => onSetLevers(leversForSetting(strings, tuning, k.setting))}
                >
                  <span className="key-chip-major note-text">{k.major.replace(' major', '')}</span>
                  <span className="key-chip-minor note-text">{k.minor.replace(' minor', 'm')}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="deck-hint">This tuning is not a major key, so no standard key fits it. Set the levers below.</p>
          )}
        </div>

        <div className="lever-row">
          <span className="label" id="levers-label" title="Each button flips that note's lever in every octave at once">Every octave</span>
          <div className="letter-toggles" role="group" aria-labelledby="levers-label">
            {LETTERS.map(letter => {
              const state = letterLeverState(strings, letter)
              return (
                <button
                  key={letter}
                  className={`letter-toggle letter-lever note-text is-${state}`}
                  aria-pressed={state === 'up' ? true : state === 'mixed' ? 'mixed' : false}
                  aria-label={`${letter} levers ${state === 'mixed' ? 'partly up' : state}`}
                  title={state === 'mixed' ? `${letter}: up in some octaves, down in others. Click to put them all ${raised.includes(letter) ? 'down' : 'up'}` : `${letter} levers ${state} in every octave. Click to flip them all`}
                  onClick={() => flipLetter(letter)}
                >
                  <span className="letter-lever-arm" aria-hidden="true" />
                  {state === 'mixed' ? `${letter}*` : noteName(letter, leverAccidental(tuning, letter, state === 'up'), true)}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <figure className="score score-range">
        <LeverRangeStaff strings={strings} onToggle={onToggleString} signature={keySignature} />
        <figcaption>
          <span>
            Every string as it sounds now, lowest on the left like the strings above. A highlighted note has its
            lever up. Click a note, or the lever on its string, to flip that one lever.
          </span>
          <label className="check score-option" title="Write the key as a key signature, here and in the chart, as a part would be written. Off, every altered note carries its own sign.">
            <input type="checkbox" checked={keySignature} onChange={e => setKeySignature(e.target.checked)} />
            Key signature
          </label>
        </figcaption>
      </figure>
    </div>
  )
}

interface LeverConsoleProps {
  strings: LeverHarpString[]
  tuning: OpenTuning
  onSetLevers: (levers: boolean[]) => void
  onAddToPlan: () => void
}

/** What the current lever setting is, and what to do with it. */
export function LeverConsole({ strings, tuning, onSetLevers, onAddToPlan }: LeverConsoleProps) {
  const preset = matchTuning(tuning)
  const key = currentKey(strings, tuning)
  const flats = LETTERS.filter(l => tuning[l] === 'flat')
  const raised = strings.filter(s => s.leverEngaged).length

  return (
    <section className="console" aria-label="Lever setting">
      <div className="console-title">
        <h2 className="setting-name note-text">{key ? `${key.major} · ${key.minor}` : nameLeverSetting(strings, tuning)}</h2>
        <p className="setting-notes">
          {raised === 0 ? 'Every lever down.' : `${raised} of ${strings.length} levers up.`}
          {' '}
          {preset ? `Tuned in ${preset.name}` : 'Custom tuning'}
          {flats.length > 0 && <>: <span className="note-text">{flats.map(l => `${l}${ACCIDENTAL_SYMBOL.flat}`).join(' ')}</span> tuned flat</>}.
        </p>
      </div>

      <div className="console-actions">
        <button className="btn btn-primary" onClick={onAddToPlan}>Add to chart</button>
        <button
          className="btn btn-ghost"
          onClick={() => onSetLevers(strings.map(() => false))}
          disabled={raised === 0}
          title="Put every lever down"
        >
          All levers down
        </button>
      </div>
    </section>
  )
}
