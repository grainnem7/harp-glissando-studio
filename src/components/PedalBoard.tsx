import { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import './boards.css'
import {
  ACCIDENTALS,
  ACCIDENTAL_SYMBOL,
  Accidental,
  LEFT_FOOT,
  Letter,
  RIGHT_FOOT,
  Setting,
  noteName
} from '../theory/harp'

interface PedalBoardProps {
  setting: Setting
  onChange: (letter: Letter, accidental: Accidental) => void
  /** A pedal to flash, e.g. the one that was just moved. */
  highlighted?: Letter | null
}

const WORD: Record<Accidental, string> = { flat: 'flat', natural: 'natural', sharp: 'sharp' }
// Clicking a pedal's name steps it round: natural, sharp, flat
const NEXT: Record<Accidental, Accidental> = { natural: 'sharp', sharp: 'flat', flat: 'natural' }

/**
 * The seven pedals, laid out as on the instrument and in a pedal diagram:
 * D C B for the left foot, E F G A for the right. Each pedal has three
 * notches: up is flat, the middle is natural, down is sharp.
 *
 * A pedal can be moved by clicking a notch, dragging it, clicking its name to
 * step through the positions, or with the arrow keys.
 */
function PedalBoard({ setting, onChange, highlighted }: PedalBoardProps) {
  const set = (letter: Letter, accidental: Accidental) => {
    if (setting[letter] !== accidental) onChange(letter, accidental)
  }

  const step = (letter: Letter, delta: number) => {
    const next = ACCIDENTALS[ACCIDENTALS.indexOf(setting[letter]) + delta]
    if (next) onChange(letter, next)
  }

  const handleKey = (letter: Letter) => (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      step(letter, -1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      step(letter, 1)
    }
  }

  // The notch under the pointer: the track is three equal notches tall
  const notchAt = (e: ReactPointerEvent<HTMLDivElement>): Accidental => {
    const rect = e.currentTarget.getBoundingClientRect()
    const index = Math.floor(((e.clientY - rect.top) / rect.height) * 3)
    return ACCIDENTALS[Math.max(0, Math.min(2, index))]
  }

  const renderPedal = (letter: Letter) => (
    <div key={letter} className={`pedal ${highlighted === letter ? 'is-highlighted' : ''}`}>
      <div
        className="pedal-track"
        data-position={setting[letter]}
        role="radiogroup"
        aria-label={`${letter} pedal`}
        onKeyDown={handleKey(letter)}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId)
          set(letter, notchAt(e))
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) set(letter, notchAt(e))
        }}
      >
        {ACCIDENTALS.map(accidental => (
          <button
            key={accidental}
            type="button"
            role="radio"
            className="pedal-notch"
            aria-checked={setting[letter] === accidental}
            aria-label={`${letter} ${WORD[accidental]}`}
            title={`${letter} ${WORD[accidental]}`}
            tabIndex={setting[letter] === accidental ? 0 : -1}
            onClick={() => set(letter, accidental)}
          />
        ))}
        <span className="pedal-mark" aria-hidden="true" />
      </div>
      <button
        type="button"
        className="pedal-name note-text"
        onClick={() => onChange(letter, NEXT[setting[letter]])}
        aria-label={`${letter} pedal is ${WORD[setting[letter]]}. Change to ${WORD[NEXT[setting[letter]]]}`}
        title="Click to step through natural, sharp and flat"
      >
        {noteName(letter, setting[letter], true)}
      </button>
    </div>
  )

  return (
    <div className="pedal-board">
      <div className="pedal-legend" aria-hidden="true">
        {ACCIDENTALS.map(accidental => (
          <span key={accidental} title={WORD[accidental]}>{ACCIDENTAL_SYMBOL[accidental]}</span>
        ))}
      </div>
      <div className="pedal-foot">
        <div className="pedal-row">{LEFT_FOOT.map(renderPedal)}</div>
        <div className="label">Left foot</div>
      </div>
      <div className="pedal-divider" aria-hidden="true" />
      <div className="pedal-foot">
        <div className="pedal-row">{RIGHT_FOOT.map(renderPedal)}</div>
        <div className="label">Right foot</div>
      </div>
    </div>
  )
}

export default PedalBoard
