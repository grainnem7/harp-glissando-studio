import { useCallback, useRef, useState } from 'react'

const LIMIT = 100
const MERGE_WINDOW_MS = 900

interface History<T> {
  past: T[]
  present: T
  future: T[]
}

/**
 * State with undo and redo. Rapid changes that share a tag (typing in a
 * field, dragging a pedal) are merged into one step, so undoing takes back
 * what felt like one action.
 */
export function useUndoable<T>(initial: T | (() => T)) {
  const [history, setHistory] = useState<History<T>>(() => ({
    past: [],
    present: typeof initial === 'function' ? (initial as () => T)() : initial,
    future: []
  }))
  const lastChange = useRef<{ tag?: string; time: number }>({ time: 0 })

  const set = useCallback((change: (current: T) => T, tag?: string, howeverLong = false) => {
    const now = Date.now()
    // `howeverLong`: changes with this tag are one step whatever the time between them (a part being played through)
    const merge = tag !== undefined && lastChange.current.tag === tag && (howeverLong || now - lastChange.current.time < MERGE_WINDOW_MS)
    lastChange.current = { tag, time: now }

    setHistory(h => {
      const next = change(h.present)
      if (next === h.present) return h
      return {
        past: merge && h.past.length > 0 ? h.past : [...h.past, h.present].slice(-LIMIT),
        present: next,
        future: []
      }
    })
  }, [])

  const undo = useCallback(() => {
    lastChange.current = { time: 0 }
    setHistory(h => (h.past.length === 0 ? h : {
      past: h.past.slice(0, -1),
      present: h.past[h.past.length - 1],
      future: [h.present, ...h.future]
    }))
  }, [])

  const redo = useCallback(() => {
    lastChange.current = { time: 0 }
    setHistory(h => (h.future.length === 0 ? h : {
      past: [...h.past, h.present],
      present: h.future[0],
      future: h.future.slice(1)
    }))
  }, [])

  /** Replace the state and forget the history, e.g. when opening another piece. */
  const reset = useCallback((value: T) => {
    lastChange.current = { time: 0 }
    setHistory({ past: [], present: value, future: [] })
  }, [])

  return {
    state: history.present,
    set,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0
  }
}
