import { useSyncExternalStore } from 'react'

/**
 * Whether lever-harp notation is written with a key signature (as a part
 * would be) or with an accidental beside every altered note. One choice for
 * the range under the harp, the chart and the printed chart, remembered
 * between visits.
 */

const KEY = 'harp-lab-key-signature'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

let value = read()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function set(on: boolean) {
  value = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Not remembered, then: it still holds for this visit
  }
  listeners.forEach(listener => listener())
}

export function useKeySignature(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, () => value), set]
}
