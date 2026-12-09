import './panels.css'
import { ROOT_NAMES } from '../theory/harp'

// One octave of piano keys: [pitch class, is black, position in white-key widths]
const KEYS: Array<[number, boolean, number]> = [
  [0, false, 0], [1, true, 0.65], [2, false, 1], [3, true, 1.75], [4, false, 2], [5, false, 3],
  [6, true, 3.6], [7, false, 4], [8, true, 4.7], [9, false, 5], [10, true, 5.8], [11, false, 6]
]

interface NotePickerProps {
  selected: number[]
  onChange: (selected: number[]) => void
  label: string
  /** A shorter keyboard, for use inside a list. */
  small?: boolean
}

/** One octave of piano keys for choosing notes, in any octave. */
function NotePicker({ selected, onChange, label, small = false }: NotePickerProps) {
  const toggle = (pc: number) =>
    onChange(selected.includes(pc) ? selected.filter(p => p !== pc) : [...selected, pc].sort((a, b) => a - b))

  return (
    <div className={`keyboard ${small ? 'keyboard-small' : ''}`} role="group" aria-label={label}>
      {KEYS.map(([pc, black, position]) => (
        <button
          key={pc}
          type="button"
          className={`key ${black ? 'key-black' : 'key-white'}`}
          style={{ left: `${(position / 7) * 100}%` }}
          aria-pressed={selected.includes(pc)}
          aria-label={ROOT_NAMES[pc]}
          title={ROOT_NAMES[pc]}
          onClick={() => toggle(pc)}
        >
          <span>{black ? '' : ROOT_NAMES[pc]}</span>
        </button>
      ))}
    </div>
  )
}

export default NotePicker
