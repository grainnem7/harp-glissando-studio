import { useRef, useState, useEffect, RefObject, PointerEvent as ReactPointerEvent } from 'react'

export interface NavTick {
  color: 'red' | 'navy' | 'neutral'
}

interface StringScrollNavigatorProps {
  /** The horizontally-scrollable strings container to drive. */
  scrollRef: RefObject<HTMLDivElement>
  /** One entry per string, for the minimap (C = red, F = navy). */
  ticks: NavTick[]
}

/**
 * A piano-app-style scroll strip. Shows the whole instrument as a minimap with
 * a draggable "viewport" window; dragging it scrolls the comfortable, fixed-
 * width strings below. The strings keep swipe-to-glissando, so scrolling lives
 * here instead of fighting that gesture.
 */
function StringScrollNavigator({ scrollRef, ticks }: StringScrollNavigatorProps) {
  const navRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  // Visible window as fractions of the full scroll width (0..1).
  const [win, setWin] = useState({ left: 0, width: 1 })

  const sync = () => {
    const el = scrollRef.current
    if (!el) return
    const sw = el.scrollWidth
    const cw = el.clientWidth
    if (sw <= 0) return
    setWin({ left: el.scrollLeft / sw, width: Math.min(1, cw / sw) })
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    sync()
    el.addEventListener('scroll', sync, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', sync)
      ro?.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef, ticks.length])

  const scrollToClientX = (clientX: number) => {
    const nav = navRef.current
    const el = scrollRef.current
    if (!nav || !el) return
    const r = nav.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (clientX - r.left) / r.width))
    // Center the visible window on the tapped position.
    const target = frac * el.scrollWidth - el.clientWidth / 2
    el.scrollLeft = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, target))
    sync()
  }

  const handleDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    draggingRef.current = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    scrollToClientX(e.clientX)
  }
  const handleMove = (e: ReactPointerEvent) => {
    if (!draggingRef.current) return
    e.preventDefault()
    scrollToClientX(e.clientX)
  }
  const handleUp = (e: ReactPointerEvent) => {
    draggingRef.current = false
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
      /* already released */
    }
  }

  // No need to scroll if everything already fits.
  if (win.width >= 0.999) return null

  return (
    <div
      className="string-nav"
      ref={navRef}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      aria-hidden="true"
    >
      <div className="string-nav-ticks">
        {ticks.map((t, i) => (
          <span key={i} className={`string-nav-tick ${t.color}`} />
        ))}
      </div>
      <div
        className="string-nav-window"
        style={{ left: `${win.left * 100}%`, width: `${win.width * 100}%` }}
      />
    </div>
  )
}

export default StringScrollNavigator
