import { KeyboardEvent, PointerEvent, useState } from 'react'
import { ACCIDENTALS, Accidental, LEFT_FOOT, Letter, PEDAL_ORDER, Setting } from '../theory/harp'

interface PedalControlProps {
  setting: Setting
  onChange: (letter: Letter, to: Accidental) => void
  /** How the pedals stood in the setting before: a pedal that has moved since is marked. */
  before?: Setting | null
  /** A setting being considered: shown faintly where it differs. */
  ghost?: Setting | null
}

const WORD: Record<Accidental, string> = { flat: 'flat', natural: 'natural', sharp: 'sharp' }
const SIGN: Record<Accidental, string> = { flat: '♭', natural: '♮', sharp: '♯' }

// The drawing: seven columns, a wider gap between the feet, three rows
const PITCH = 54
const GAP = 30
const LEFT = 34
const ROW = 34
const TOP = 8
const WIDTH = LEFT + PITCH * 7 + GAP + 6
const MID = TOP + ROW * 1.5 + 14
const BLOCK = 30
/** How far a flat or sharp pedal stands clear of the line. */
const CLEAR = 8
const xOf = (i: number) => LEFT + PITCH / 2 + i * PITCH + (i > 2 ? GAP : 0)
/** The top of a pedal's block: clear above the line for flat, across it for natural, clear below it for sharp. */
const yOf = (at: Accidental) => (at === 'flat' ? MID - BLOCK - CLEAR : at === 'natural' ? MID - BLOCK / 2 : MID + CLEAR)
/** The middle of each of the three places. */
const PLACE: Record<Accidental, number> = { flat: MID - CLEAR - BLOCK / 2, natural: MID, sharp: MID + CLEAR + BLOCK / 2 }

/**
 * The seven pedals as the pedal diagram draws them, large: D C B for the left
 * foot, E F G A for the right, each above the line for flat, across it for
 * natural, below it for sharp. Click a place, drag the pedal, or use the
 * arrow keys.
 */
function PedalControl({ setting, onChange, before = null, ghost = null }: PedalControlProps) {
  const [over, setOver] = useState<{ letter: Letter; at: Accidental } | null>(null)

  /** The place under the pointer, from where it is in the pedal's column. */
  const placeAt = (e: PointerEvent<SVGRectElement>): Accidental => {
    const rect = e.currentTarget.getBoundingClientRect()
    const third = Math.max(0, Math.min(2, Math.floor(((e.clientY - rect.top) / rect.height) * 3)))
    return ACCIDENTALS[third]
  }

  const onKey = (e: KeyboardEvent, letter: Letter) => {
    const at = ACCIDENTALS.indexOf(setting[letter])
    const to = e.key === 'ArrowUp' ? at - 1 : e.key === 'ArrowDown' ? at + 1 : null
    if (to === null) return
    e.preventDefault()
    if (to >= 0 && to <= 2) onChange(letter, ACCIDENTALS[to])
  }

  const divide = LEFT + PITCH * 3 + GAP / 2

  return (
    <svg className="s-board" width={WIDTH} height={196} viewBox={`0 0 ${WIDTH} 196`} role="group" aria-label="The seven pedals">
      {/* The three places, named at the left */}
      {ACCIDENTALS.map(place => (
        <text key={place} className="is-place" x={6} y={PLACE[place] + 6} aria-hidden="true">{SIGN[place]}</text>
      ))}
      <line className="is-line" x1={LEFT} x2={WIDTH - 6} y1={MID} y2={MID} />
      <line className="is-line" x1={divide} x2={divide} y1={MID - BLOCK - CLEAR - 6} y2={MID + BLOCK + CLEAR + 6} />

      {PEDAL_ORDER.map((letter, i) => {
        const at = setting[letter]
        const x = xOf(i)
        const moved = before !== null && before[letter] !== at
        const considered = ghost && ghost[letter] !== at ? ghost[letter] : over && over.letter === letter && over.at !== at ? over.at : null
        return (
          <g
            key={letter}
            className={moved ? 'is-new' : ''}
            role="slider"
            tabIndex={0}
            aria-label={`${letter} pedal`}
            aria-valuemin={0}
            aria-valuemax={2}
            aria-valuenow={ACCIDENTALS.indexOf(at)}
            aria-valuetext={`${letter} ${WORD[at]}`}
            aria-orientation="vertical"
            onKeyDown={e => onKey(e, letter)}
          >
            <title>{`${letter} pedal: up for ${letter}♭, the middle for ${letter}♮, down for ${letter}♯`}</title>
            <rect className="is-ring" x={x - PITCH / 2 + 3} y={MID - ROW * 1.5 - 3} width={PITCH - 6} height={ROW * 3 + 6} rx={6} />
            {considered && <rect className="is-ghost" x={x - 8} y={yOf(considered)} width={16} height={BLOCK} rx={3} />}
            <rect className="is-block" x={x - 8} y={yOf(at)} width={16} height={BLOCK} rx={3} />
            <text className="is-name" x={x} y={158} textAnchor="middle">
              {letter}
              <tspan className={at === 'natural' ? 'is-natural-sign' : ''}>{SIGN[at]}</tspan>
            </text>
            <rect
              className="is-cell"
              x={x - PITCH / 2}
              y={MID - ROW * 1.5}
              width={PITCH}
              height={ROW * 3}
              onPointerDown={e => {
                e.currentTarget.setPointerCapture(e.pointerId)
                onChange(letter, placeAt(e))
              }}
              onPointerMove={e => {
                const to = placeAt(e)
                if (e.buttons === 1 || e.pointerType === 'touch') {
                  if (to !== at) onChange(letter, to)
                } else if (!over || over.letter !== letter || over.at !== to) {
                  setOver({ letter, at: to })
                }
              }}
              onPointerLeave={() => setOver(null)}
            />
          </g>
        )
      })}

      <text className="is-foot" x={LEFT + PITCH * 1.5} y={190} textAnchor="middle">Left foot</text>
      <text className="is-foot" x={LEFT + PITCH * (LEFT_FOOT.length + 2) + GAP} y={190} textAnchor="middle">Right foot</text>
    </svg>
  )
}

export default PedalControl
