import { useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle, ForwardedRef, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import './strings.css'
import { useCompactControls } from '../hooks/useCompactControls'
import type { Fingertip } from '../hooks/useHandDetection'
import type { PlayStyle } from '../hooks/useAudioEngine'
import StringScrollNavigator from './StringScrollNavigator'
import { absoluteIndex, stringRise } from './stringShape'

export interface StageString {
  /** Letter name of the string, whatever its pedal or lever does to it. */
  letter: string
  octave: number
  /** The note it sounds now, as shown above the string, e.g. "B♭". */
  label: string
  /** True when a pedal or lever has moved it from its natural (or tuned) pitch. */
  altered: boolean
}

interface StringStageProps {
  strings: StageString[]
  onPluck: (index: number, style: PlayStyle) => void
  ariaLabel: string
  hoverMode?: boolean
  /** Lever harp: whether each string's lever is up. Omit for a pedal harp. */
  levers?: boolean[]
  onToggleLever?: (index: number) => void
  /** Changes whenever the strings are damped, to still them on screen too. */
  dampSignal?: number
  /** Webcam mode (experimental): fingertip positions in viewport coordinates. */
  fingertips?: Fingertip[]
}

/** What the rest of the app can ask of the strings. */
export interface StringStageHandle {
  /** Show these strings vibrating, as when a part is played back. They are named by letter and octave. */
  vibrate: (strings: Array<{ letter: string; octave: number }>) => void
}

interface Vibration {
  start: number
  amplitude: number
  decay: number
  frequency: number
  /** Where along the string it was plucked, 0 (top) to 1 (bottom). */
  at: number
}

interface Geometry {
  width: number
  height: number
  top: number
  centres: number[]
}

const WEBCAM_GLISS_STEP_MS = 15
// The lowest strings of a harp are wire-wound: everything below this position (G2 and down)
const LAST_WIRE_STRING = 11

const colourOf = (letter: string) => (letter === 'C' ? 'red' : letter === 'F' ? 'navy' : 'neutral')

/**
 * The strings of the harp, drawn as an instrument: heavier wire strings in
 * the bass, red Cs and blue Fs, running down to a sloping soundboard. A
 * plucked string visibly vibrates and dies away.
 *
 * The drawing is a canvas; each string also has an invisible column over it
 * that carries its name, takes the pointer, and (on a lever harp) holds its
 * lever, so everything stays reachable by touch, mouse and keyboard.
 */
function StringStage({
  strings,
  onPluck,
  ariaLabel,
  hoverMode = false,
  levers,
  onToggleLever,
  dampSignal = 0,
  fingertips
}: StringStageProps, ref: ForwardedRef<StringStageHandle>) {
  const isCompact = useCompactControls()
  const containerRef = useRef<HTMLDivElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const geometryRef = useRef<Geometry | null>(null)
  const vibrationsRef = useRef<Map<number, Vibration>>(new Map())
  const frameRef = useRef<number>()
  const stringsRef = useRef(strings)
  stringsRef.current = strings

  const isPointerDownRef = useRef(false)
  const touchMapRef = useRef<Map<number, number>>(new Map()) // pointerId -> string index
  const timersRef = useRef<Set<number>>(new Set())
  const fingerStringRef = useRef<Map<string, number>>(new Map())
  const [cursor, setCursor] = useState(0)
  const [announcement, setAnnouncement] = useState('')

  const hasLevers = Boolean(levers)
  // Changes when the range shown changes
  const firstString = strings[0] ? `${strings[0].letter}${strings[0].octave}` : ''

  // ---------------------------------------------------------------- Drawing

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const geometry = geometryRef.current
    const wrapper = wrapperRef.current
    if (!canvas || !geometry || !wrapper) return false
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    const list = stringsRef.current
    const { width, height, top, centres } = geometry
    // The columns are measured after every change of range or tuning; until
    // that has happened the old measurements do not fit these strings
    if (list.length === 0 || centres.length !== list.length) return false
    const ratio = canvas.width / width
    const style = getComputedStyle(wrapper)
    const token = (name: string) => style.getPropertyValue(name).trim()
    const colours = {
      red: token('--string-c'),
      navy: token('--string-f'),
      gut: token('--string-gut'),
      wire: token('--string-wire'),
      wood: token('--wood'),
      woodEdge: token('--wood-edge')
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const bottoms = list.map(s => height * (1 - stringRise(s.letter, s.octave) / 100))
    // Soundboard: the sloping wooden plane the strings run down to
    const first = 0
    const last = list.length - 1
    const slope = last > first ? (bottoms[last] - bottoms[first]) / (centres[last] - centres[first]) : 0
    // Not laid out yet (the stylesheet has not arrived): the next measurement will draw
    if (!Number.isFinite(slope) || centres[last] === centres[first]) return false
    const edgeY = (x: number) => bottoms[first] + (x - centres[first]) * slope
    const board = new Path2D()
    board.moveTo(0, edgeY(0))
    list.forEach((_, i) => board.lineTo(centres[i], bottoms[i]))
    board.lineTo(width, edgeY(width))
    board.lineTo(width, height)
    board.lineTo(0, height)
    board.closePath()

    // Kept plain: a faint plane and the line the strings are anchored along,
    // so that the strings themselves are what the eye reads
    ctx.save()
    ctx.globalAlpha = 0.16
    ctx.fillStyle = colours.wood
    ctx.fill(board)
    ctx.restore()

    ctx.beginPath()
    ctx.moveTo(0, edgeY(0))
    list.forEach((_, i) => ctx.lineTo(centres[i], bottoms[i]))
    ctx.lineTo(width, edgeY(width))
    ctx.strokeStyle = colours.woodEdge
    ctx.lineWidth = 1
    ctx.stroke()

    // Strings
    const now = performance.now()
    let moving = false
    ctx.lineCap = 'round'
    list.forEach((string, i) => {
      const x = centres[i]
      const yTop = top
      const yBottom = bottoms[i]
      const position = absoluteIndex(string.letter, string.octave)
      const t = Math.max(0, Math.min(1, position / 46))
      const kind = colourOf(string.letter)
      const isWire = position <= LAST_WIRE_STRING
      const colour = kind === 'red' ? colours.red : kind === 'navy' ? colours.navy : isWire ? colours.wire : colours.gut
      const gauge = (isWire ? 3.6 : 2.6) - 1.5 * Math.pow(t, 0.8)

      const vibration = vibrationsRef.current.get(i)
      let amplitude = 0
      let phase = 0
      let peak = 0.5
      if (vibration) {
        const elapsed = (now - vibration.start) / 1000
        amplitude = vibration.amplitude * Math.exp(-elapsed / vibration.decay)
        if (amplitude < 0.2) {
          vibrationsRef.current.delete(i)
          amplitude = 0
        } else {
          moving = true
          phase = Math.sin(elapsed * vibration.frequency * Math.PI * 2)
          // The kink travels from where the finger left the string to the middle
          peak = vibration.at + (0.5 - vibration.at) * Math.min(1, elapsed / 0.18)
        }
      }

      const yPeak = yTop + (yBottom - yTop) * peak
      if (amplitude > 0) {
        // The blur of a vibrating string: a soft spindle, widest where it swings most
        ctx.beginPath()
        ctx.moveTo(x, yTop)
        ctx.quadraticCurveTo(x - amplitude * 2, yPeak, x, yBottom)
        ctx.quadraticCurveTo(x + amplitude * 2, yPeak, x, yTop)
        ctx.globalAlpha = 0.22
        ctx.fillStyle = colour
        ctx.fill()
      }

      ctx.globalAlpha = amplitude > 0 ? 1 : kind === 'neutral' ? 0.82 : 0.95
      ctx.strokeStyle = colour
      ctx.lineWidth = gauge
      ctx.beginPath()
      ctx.moveTo(x, yTop)
      if (amplitude > 0) ctx.quadraticCurveTo(x + amplitude * 2 * phase, yPeak, x, yBottom)
      else ctx.lineTo(x, yBottom)
      ctx.stroke()

      // Where the string meets the neck and the soundboard
      ctx.globalAlpha = 1
      ctx.fillStyle = colours.woodEdge
      ctx.beginPath()
      ctx.arc(x, yBottom, Math.max(1.6, gauge * 0.75), 0, Math.PI * 2)
      ctx.fill()
    })
    ctx.globalAlpha = 1
    return moving
  }, [])

  const animate = useCallback(() => {
    frameRef.current = undefined
    if (draw()) frameRef.current = requestAnimationFrame(animate)
  }, [draw])

  const requestDraw = useCallback(() => {
    if (frameRef.current === undefined) frameRef.current = requestAnimationFrame(animate)
  }, [animate])

  // Measure the columns so the drawing lines up with them exactly
  const measure = useCallback(() => {
    const wrapper = wrapperRef.current
    const canvas = canvasRef.current
    if (!wrapper || !canvas) return
    const columns = Array.from(wrapper.querySelectorAll<HTMLElement>('.harp-string'))
    if (columns.length === 0) return

    // The canvas itself must not be what holds the wrapper wide when the window narrows
    canvas.style.width = '0px'
    canvas.style.height = '0px'
    const width = wrapper.scrollWidth
    const height = wrapper.clientHeight
    if (width === 0 || height === 0) return
    const anchor = columns[0].querySelector<HTMLElement>('.string-anchor')
    const top = anchor ? anchor.offsetTop + anchor.offsetHeight : 0

    geometryRef.current = {
      width,
      height,
      top,
      centres: columns.map(column => column.offsetLeft + column.offsetWidth / 2)
    }

    // Sharp on high-density screens, without making a very wide canvas enormous
    const ratio = Math.min(window.devicePixelRatio || 1, width > 1600 ? 2 : 3)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    draw()
  }, [draw])

  useEffect(() => {
    measure()
    const wrapper = wrapperRef.current
    if (!wrapper || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(wrapper)
    return () => observer.disconnect()
  }, [measure, strings.length, isCompact, hasLevers])

  // Redraw when what the strings are changes (range, tuning)
  useEffect(() => {
    vibrationsRef.current.clear()
    fingerStringRef.current.clear()
    requestDraw()
  }, [strings.length, firstString, requestDraw])

  // Damping stills the strings on screen as well
  useEffect(() => {
    if (dampSignal === 0) return
    const now = performance.now()
    vibrationsRef.current.forEach(vibration => {
      const elapsed = (now - vibration.start) / 1000
      vibration.amplitude *= Math.exp(-elapsed / vibration.decay)
      vibration.start = now
      vibration.decay = 0.05
    })
    requestDraw()
  }, [dampSignal, requestDraw])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach(timer => window.clearTimeout(timer))
      if (frameRef.current !== undefined) {
        cancelAnimationFrame(frameRef.current)
        // Cleared, so that drawing can be requested again if the stage is shown again
        frameRef.current = undefined
      }
    }
  }, [])

  // ---------------------------------------------------------------- Playing

  const pluck = (index: number, style: PlayStyle = 'pluck', at = 0.42) => {
    if (!strings[index]) return
    onPluck(index, style)
    shake(index, style, at)
  }

  /** Set a string visibly vibrating. */
  const shake = (index: number, style: PlayStyle = 'pluck', at = 0.42) => {
    const string = stringsRef.current[index]
    if (!string) return
    const t = Math.max(0, Math.min(1, absoluteIndex(string.letter, string.octave) / 46))
    vibrationsRef.current.set(index, {
      start: performance.now(),
      amplitude: (6.5 - 4.2 * t) * (style === 'gliss' ? 0.62 : 1),
      decay: 1.7 - 1.25 * t,
      frequency: 7 + 8 * t,
      at: Math.max(0.12, Math.min(0.88, at))
    })
    requestDraw()
  }

  const shakeRef = useRef(shake)
  shakeRef.current = shake
  useImperativeHandle(ref, () => ({
    vibrate: struck => {
      for (const { letter, octave } of struck) {
        const index = stringsRef.current.findIndex(string => string.letter === letter && string.octave === octave)
        if (index >= 0) shakeRef.current(index)
      }
    }
  }), [])

  // Always call the latest pluck from effects and timers
  const pluckRef = useRef(pluck)
  pluckRef.current = pluck

  const later = (fn: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer)
      fn()
    }, ms)
    timersRef.current.add(timer)
  }

  const stringIndexAt = (clientX: number, clientY: number): number => {
    const column = document.elementFromPoint(clientX, clientY)?.closest('.harp-string')
    if (!column || !wrapperRef.current?.contains(column)) return -1
    return Number((column as HTMLElement).dataset.index)
  }

  /** How far down the string the pointer is, 0 to 1. */
  const pluckPoint = (index: number, clientY: number): number => {
    const geometry = geometryRef.current
    const wrapper = wrapperRef.current
    const string = strings[index]
    if (!geometry || !wrapper || !string) return 0.42
    const y = clientY - wrapper.getBoundingClientRect().top
    const bottom = geometry.height * (1 - stringRise(string.letter, string.octave) / 100)
    return (y - geometry.top) / Math.max(1, bottom - geometry.top)
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // In hover mode the mouse plays without clicking
    if (hoverMode && e.pointerType === 'mouse') return

    const index = stringIndexAt(e.clientX, e.clientY)
    if (index >= 0) {
      e.preventDefault()
      isPointerDownRef.current = true
      touchMapRef.current.set(e.pointerId, index)
      pluck(index, 'pluck', pluckPoint(index, e.clientY))
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return
    e.preventDefault()

    const index = stringIndexAt(e.clientX, e.clientY)
    if (index < 0) return
    const previous = touchMapRef.current.get(e.pointerId)
    if (previous === index) return
    touchMapRef.current.set(e.pointerId, index)

    if (previous === undefined || previous < 0) {
      pluck(index, 'pluck', pluckPoint(index, e.clientY))
      return
    }
    // Sound every string crossed since the last event, in order
    const step = index > previous ? 1 : -1
    for (let i = previous + step; i !== index + step; i += step) {
      pluck(i, 'gliss', pluckPoint(i, e.clientY))
    }
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    touchMapRef.current.delete(e.pointerId)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (touchMapRef.current.size === 0) {
      isPointerDownRef.current = false
    }
  }

  // Keyboard: arrow keys walk along the strings, playing each one
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    let next = cursor
    if (e.key === 'ArrowRight') next = Math.min(strings.length - 1, cursor + 1)
    else if (e.key === 'ArrowLeft') next = Math.max(0, cursor - 1)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = strings.length - 1
    else if (e.key !== ' ' && e.key !== 'Enter') return

    e.preventDefault()
    setCursor(next)
    pluck(next, e.repeat ? 'gliss' : 'pluck')
    const string = strings[next]
    setAnnouncement(`${string.label} ${string.octave}`)
    wrapperRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  // Keep the keyboard cursor on a string that exists
  useEffect(() => {
    setCursor(current => Math.min(current, Math.max(0, strings.length - 1)))
  }, [strings.length])

  // Webcam mode: a finger plucks a string when it arrives over it, and sweeping
  // across several strings plays each one in order (a glissando).
  useEffect(() => {
    const fingerStrings = fingerStringRef.current
    const wrapper = wrapperRef.current
    if (!fingertips || !wrapper) {
      fingerStrings.clear()
      return
    }

    const bounds = wrapper.getBoundingClientRect()
    const rects = Array.from(wrapper.querySelectorAll('.harp-string')).map(el => el.getBoundingClientRect())
    const indexAt = (x: number, y: number) => {
      if (y < bounds.top || y > bounds.bottom) return -1
      return rects.findIndex(rect => x >= rect.left && x < rect.right)
    }

    const seen = new Set<string>()
    fingertips.forEach(fingertip => {
      const fingerId = `${fingertip.hand}_${fingertip.finger}`
      seen.add(fingerId)
      const current = indexAt(fingertip.x, fingertip.y)
      const previous = fingerStrings.get(fingerId)

      if (current === -1) {
        fingerStrings.delete(fingerId)
        return
      }
      if (current === previous) return

      if (previous === undefined) {
        pluckRef.current(current)
      } else {
        const step = current > previous ? 1 : -1
        let delay = 0
        for (let i = previous + step; i !== current + step; i += step) {
          const index = i
          later(() => pluckRef.current(index, 'gliss'), delay)
          delay += WEBCAM_GLISS_STEP_MS
        }
      }
      fingerStrings.set(fingerId, current)
    })

    Array.from(fingerStrings.keys()).forEach(fingerId => {
      if (!seen.has(fingerId)) fingerStrings.delete(fingerId)
    })
  }, [fingertips])

  return (
    <div className="string-stage">
      {isCompact && (
        <StringScrollNavigator
          scrollRef={containerRef}
          ticks={strings.map(s => ({ color: colourOf(s.letter) }))}
        />
      )}

      <div
        className="harp-strings-container"
        ref={containerRef}
        role="application"
        aria-label={ariaLabel}
        aria-roledescription="harp strings"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div className={`strings-wrapper ${levers ? 'has-levers' : ''}`} ref={wrapperRef}>
          <canvas className="strings-canvas" ref={canvasRef} aria-hidden="true" />
          {strings.map((string, index) => (
            <div
              key={index}
              data-index={index}
              className={`harp-string ${colourOf(string.letter)} ${index === cursor ? 'is-cursor' : ''}`}
              onMouseEnter={hoverMode ? e => pluck(index, 'gliss', pluckPoint(index, e.clientY)) : undefined}
            >
              <div className={`string-label note-text ${string.altered ? 'is-altered' : ''}`}>
                {string.label}
                {string.letter === 'C' && <span className="string-octave">{string.octave}</span>}
              </div>
              {levers && (
                <button
                  type="button"
                  className={`lever ${levers[index] ? 'is-up' : ''}`}
                  aria-pressed={Boolean(levers[index])}
                  aria-label={`Lever for string ${index + 1}, ${string.label}${string.octave}`}
                  title={`${string.label}${string.octave}: lever ${levers[index] ? 'up' : 'down'}`}
                  onClick={e => {
                    e.stopPropagation()
                    onToggleLever?.(index)
                  }}
                  onPointerDown={e => e.stopPropagation()}
                  onPointerUp={e => e.stopPropagation()}
                >
                  <span className="lever-arm" aria-hidden="true" />
                </button>
              )}
              <span className="string-anchor" aria-hidden="true" />
            </div>
          ))}
        </div>
      </div>
      <span className="visually-hidden" aria-live="polite">{announcement}</span>
    </div>
  )
}

export default forwardRef(StringStage)
