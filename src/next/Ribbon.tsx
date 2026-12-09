import { PointerEvent, useCallback, useEffect, useRef, useState } from 'react'

export interface RibbonString {
  /** What the string is called, for the hand and for a screen reader: "C4". */
  name: string
  letter: string
}

interface RibbonProps {
  strings: RibbonString[]
  /** A string has been plucked, or crossed in a sweep. */
  onPluck: (index: number, swept: boolean) => void
  /** Strings to show as sounding just now, set from outside (a scale being played). */
  sounding?: number[]
}

const WIDTH = 1000
const HEIGHT = 84

/**
 * The strings along the foot of the page: red C and blue F as on the harp,
 * the bass strings heavier, their tops falling away as the neck of a harp
 * does. Click one to pluck it; drag across to sweep.
 */
function Ribbon({ strings, onPluck, sounding = [] }: RibbonProps) {
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<number | null>(null)
  const [plucked, setPlucked] = useState<Record<number, number>>({})

  const count = strings.length
  const x = (i: number) => (count < 2 ? WIDTH / 2 : 8 + (i / (count - 1)) * (WIDTH - 16))

  const indexAt = (clientX: number): number | null => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect || count === 0) return null
    const at = ((clientX - rect.left) / rect.width) * WIDTH
    return Math.max(0, Math.min(count - 1, Math.round(((at - 8) / (WIDTH - 16)) * (count - 1))))
  }

  const mark = useCallback((index: number) => setPlucked(now => ({ ...now, [index]: (now[index] ?? 0) + 1 })), [])

  // Strings set sounding from outside swell in the same way
  const shown = useRef('')
  useEffect(() => {
    const key = sounding.join(',')
    if (key === shown.current) return
    shown.current = key
    sounding.forEach(mark)
  }, [sounding, mark])

  const pluck = (index: number, swept: boolean) => {
    mark(index)
    onPluck(index, swept)
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    const index = indexAt(e.clientX)
    if (index === null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    last.current = index
    pluck(index, false)
  }

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (last.current === null) return
    const index = indexAt(e.clientX)
    if (index === null || index === last.current) return
    // Every string the hand crosses, in order
    const step = index > last.current ? 1 : -1
    for (let i = last.current + step; i !== index + step; i += step) pluck(i, true)
    last.current = index
  }

  const up = () => {
    last.current = null
  }

  return (
    <div
      className="s-ribbon"
      ref={box}
      role="img"
      aria-label={`The harp's ${count} strings. Click one to pluck it, or drag across them for a glissando.`}
      title="Click a string to pluck it, or drag across them"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        {strings.map((string, i) => {
          const along = count < 2 ? 0 : i / (count - 1)
          const kind = string.letter === 'C' ? 'is-c' : string.letter === 'F' ? 'is-f' : i < 12 && count > 40 ? 'is-wire' : ''
          return (
            <line
              // A new key each time it is plucked, so that the swell starts again
              key={`${i}:${plucked[i] ?? 0}`}
              className={`s-string ${kind} ${plucked[i] ? 'is-sounding' : ''}`}
              x1={x(i)}
              x2={x(i)}
              y1={12 + 14 * along}
              y2={HEIGHT - 22}
              strokeWidth={2.6 - 1.9 * along}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </svg>
      {/* The C strings named, to find the octave by */}
      <div className="s-ribbon-names" aria-hidden="true">
        {strings.map((string, i) => (string.letter === 'C' ? <span key={i} style={{ left: `${(x(i) / WIDTH) * 100}%` }}>{string.name}</span> : null))}
      </div>
    </div>
  )
}

export default Ribbon
