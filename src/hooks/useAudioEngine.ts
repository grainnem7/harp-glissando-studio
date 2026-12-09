import { useState, useCallback, useEffect } from 'react'
import { PedalPositions, PedalNote } from '../types'
import {
  HarpType,
  loadHarp,
  isHarpLoaded,
  isAudioRunning,
  startAudio,
  playHarpNote,
  stopAllNotes
} from '../audio/harpPlayer'

// If samples are still downloading after this long (slow connection), let the
// user in anyway: notes use the synthesized fallback until the samples arrive.
const LOAD_GRACE_MS = 8000

const ACCIDENTAL_SUFFIX = { flat: 'b', natural: '', sharp: '#' } as const

/**
 * How a string was set in motion: a single pluck, as part of a sweep across
 * the strings, or as one note of a part being played back.
 */
export type PlayStyle = 'pluck' | 'gliss' | 'part'

/** Name of the pitch a pedal harp string sounds, e.g. ("C", 4, C♭ pedal) -> "Cb4". */
export function soundingNote(note: string, octave: number, pedalPositions?: PedalPositions): string {
  const position = pedalPositions?.[note as PedalNote]
  return `${note}${position ? ACCIDENTAL_SUFFIX[position] : ''}${octave}`
}

export function useAudioEngine(harpType: HarpType) {
  const [isAudioStarted, setIsAudioStarted] = useState(isAudioRunning)
  const [loadedTypes, setLoadedTypes] = useState<Partial<Record<HarpType, boolean>>>(() => ({
    celtic: isHarpLoaded('celtic'),
    concert: isHarpLoaded('concert')
  }))
  const [graceElapsed, setGraceElapsed] = useState(false)
  const [usingFallback, setUsingFallback] = useState(false)

  // Download samples for the current harp straight away (no gesture needed)
  useEffect(() => {
    let cancelled = false
    loadHarp(harpType).then(ok => {
      if (cancelled) return
      if (ok) {
        setLoadedTypes(prev => ({ ...prev, [harpType]: true }))
        setUsingFallback(false)
      } else {
        setUsingFallback(true)
        setGraceElapsed(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [harpType])

  useEffect(() => {
    const timer = window.setTimeout(() => setGraceElapsed(true), LOAD_GRACE_MS)
    return () => window.clearTimeout(timer)
  }, [])

  // Browsers only start audio from a user gesture: unlock on the first one.
  useEffect(() => {
    if (isAudioStarted) return

    const unlock = () => {
      startAudio()
        .then(running => {
          if (running) setIsAudioStarted(true)
        })
        .catch(error => console.warn('Could not start audio:', error))
    }

    const events = ['pointerup', 'touchend', 'click', 'keydown'] as const
    events.forEach(event => document.addEventListener(event, unlock))
    return () => events.forEach(event => document.removeEventListener(event, unlock))
  }, [isAudioStarted])

  /**
   * Sound a string. `stringId` identifies the physical string so that plucking
   * it again replaces its previous sound; `note` is the pitch it currently gives.
   */
  const playString = useCallback((stringId: string, note: string, style: PlayStyle = 'pluck') => {
    // A sweep is played more lightly than a single pluck; a little variation keeps it alive
    // A part played back is neither a whisper nor every note at full strength
    const velocity = style === 'gliss'
      ? 0.42 + Math.random() * 0.16
      : style === 'part'
        ? 0.66 + Math.random() * 0.1
        : 0.78 + Math.random() * 0.14
    playHarpNote(harpType, note, { velocity, stringId })
  }, [harpType])

  const samplesReady = Boolean(loadedTypes[harpType])

  return {
    playString,
    /** Damp every ringing string. */
    dampAll: stopAllNotes,
    /** Real samples for the current harp are loaded. */
    samplesReady,
    /** Samples failed to load; the synthesized fallback is in use. */
    usingFallback,
    /** The audio context has been unlocked by a user gesture. */
    isAudioStarted,
    /** The instrument can be played (with samples, or the fallback after a slow/failed load). */
    isReady: isAudioStarted && (samplesReady || graceElapsed)
  }
}
