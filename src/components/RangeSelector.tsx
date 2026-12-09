import { HarpRange } from '../utils/musicTheory'

interface RangeSelectorProps {
  currentRange: HarpRange
  onRangeChange: (range: HarpRange) => void
  /** Use a dropdown instead of a row of buttons where space is tight. */
  compact?: boolean
}

const RANGES: Array<{ id: HarpRange; label: string; detail: string; short: string }> = [
  { id: 'full', label: 'All', detail: 'All 47 strings, C1 to G7', short: 'All strings' },
  { id: 'lower', label: 'Low', detail: 'C1 to B4', short: 'Low: C1–B4' },
  { id: 'middle', label: 'Middle', detail: 'C2 to B5', short: 'Middle: C2–B5' },
  { id: 'upper', label: 'High', detail: 'C4 to G7', short: 'High: C4–G7' },
  { id: 'compact', label: '2 octaves', detail: 'C3 to B4', short: '2 octaves: C3–B4' }
]

/** Which part of the pedal harp's range is shown. */
function RangeSelector({ currentRange, onRangeChange, compact = false }: RangeSelectorProps) {
  if (compact) {
    return (
      <select
        className="field range-select"
        value={currentRange}
        onChange={e => onRangeChange(e.target.value as HarpRange)}
        aria-label="Strings shown"
      >
        {RANGES.map(range => (
          <option key={range.id} value={range.id}>{range.short}</option>
        ))}
      </select>
    )
  }

  return (
    <div className="segmented" role="group" aria-label="Strings shown">
      {RANGES.map(range => (
        <button
          key={range.id}
          aria-pressed={currentRange === range.id}
          title={range.detail}
          onClick={() => onRangeChange(range.id)}
        >
          {range.label}
        </button>
      ))}
    </div>
  )
}

export default RangeSelector
