import { useState, useCallback, useEffect, useRef } from 'react'
import { PedalPositions } from '../types'
import { applyPedalToNote } from '../utils/musicTheory'
import {
  HarpType,
  initHarp,
  playHarpNote,
  playHarpGlissando,
  stopAllNotes as stopHarpNotes
} from '../audio/harpPlayer'

export function useAudioEngine() {
  const [isLoaded, setIsLoaded] = useState(false)
  const [isAudioStarted, setIsAudioStarted] = useState(false)
  const [currentHarpType, setCurrentHarpType] = useState<HarpType>('concert')
  const initPromiseRef = useRef<Promise<void> | null>(null)

  // Initialize audio based on harp type
  const initializeAudio = useCallback(async (harpType?: HarpType) => {
    // Determine which harp type to initialize
    const typeToInit = harpType || currentHarpType

    // Avoid re-initialization if already in progress
    if (initPromiseRef.current) {
      await initPromiseRef.current
      return
    }

    try {
      console.log(`Initializing ${typeToInit} harp audio...`)

      // Store the initialization promise
      initPromiseRef.current = initHarp(typeToInit)
      await initPromiseRef.current

      setIsAudioStarted(true)
      setIsLoaded(true)
      setCurrentHarpType(typeToInit)

      console.log(`${typeToInit} harp audio initialized`)
    } catch (error) {
      console.error('Failed to initialize audio:', error)
    } finally {
      initPromiseRef.current = null
    }
  }, [currentHarpType])

  // Auto-initialize on first user interaction
  useEffect(() => {
    const startAudio = async () => {
      if (!isAudioStarted) {
        await initializeAudio()
      }
    }

    document.addEventListener('touchstart', startAudio, { once: true })
    document.addEventListener('mousedown', startAudio, { once: true })
    document.addEventListener('click', startAudio, { once: true })

    return () => {
      document.removeEventListener('touchstart', startAudio)
      document.removeEventListener('mousedown', startAudio)
      document.removeEventListener('click', startAudio)
    }
  }, [isAudioStarted, initializeAudio])

  // Play a single note
  const playNote = useCallback((
    note: string,
    octave: number,
    pedalPositionsOrFrequency: PedalPositions | number,
    harpType?: HarpType
  ) => {
    // Determine harp type (lever harp uses celtic, pedal harp uses concert)
    const type = harpType || currentHarpType

    // If not loaded, try to initialize first
    if (!isLoaded) {
      initializeAudio(type).then(() => {
        // Retry playing the note after initialization
        playNote(note, octave, pedalPositionsOrFrequency, type)
      })
      return
    }

    try {
      let noteToPlay: string
      let frequency: number

      // Check if we're given a direct frequency (lever harp mode) or need to calculate it (pedal harp mode)
      if (typeof pedalPositionsOrFrequency === 'number') {
        // Lever harp mode - frequency provided
        frequency = pedalPositionsOrFrequency
        // Construct the note name with octave
        noteToPlay = `${note}${octave}`
      } else {
        // Pedal harp mode - calculate from pedal positions
        const result = applyPedalToNote(note, octave, pedalPositionsOrFrequency)
        frequency = result.frequency

        // Determine the actual note with accidentals based on pedal position
        const pedalPosition = pedalPositionsOrFrequency[note as keyof PedalPositions]
        let accidental = ''
        if (pedalPosition === 'sharp') accidental = '#'
        else if (pedalPosition === 'flat') accidental = 'b'
        noteToPlay = `${note}${accidental}${octave}`
      }

      // Dynamic velocity for more musical expression
      const velocity = 0.6 + Math.random() * 0.25

      // Play the note using the harp sampler
      // Use frequency if available for more accurate pitch
      playHarpNote(type, noteToPlay, 2, velocity)

    } catch (error) {
      console.warn('Audio playback error:', error)
    }
  }, [isLoaded, currentHarpType, initializeAudio])

  // Play a glissando
  const playGlissando = useCallback((
    notes: Array<{note: string, octave: number, frequency?: number}>,
    pedalPositions?: PedalPositions,
    harpType?: HarpType
  ) => {
    // Determine harp type
    const type = harpType || currentHarpType

    if (!isLoaded) {
      initializeAudio(type).then(() => {
        playGlissando(notes, pedalPositions, type)
      })
      return
    }

    if (notes.length === 0) return

    try {
      // Convert notes to format expected by harpPlayer
      const harpNotes = notes.map(noteData => {
        let noteToPlay: string

        // Check if frequency is provided directly (lever harp mode)
        if (noteData.frequency) {
          // For lever harp, construct note name
          noteToPlay = `${noteData.note}${noteData.octave}`
        } else if (pedalPositions) {
          // Calculate note from pedal positions (pedal harp mode)
          const pedalPosition = pedalPositions[noteData.note as keyof PedalPositions]
          let accidental = ''
          if (pedalPosition === 'sharp') accidental = '#'
          else if (pedalPosition === 'flat') accidental = 'b'
          noteToPlay = `${noteData.note}${accidental}${noteData.octave}`
        } else {
          // Fallback to natural note
          noteToPlay = `${noteData.note}${noteData.octave}`
        }

        const velocity = 0.5 + Math.random() * 0.3
        return { note: noteToPlay, velocity }
      })

      // Play the glissando with appropriate speed
      playHarpGlissando(type, harpNotes, 25) // 25ms between notes for smooth gliss

    } catch (error) {
      console.warn('Glissando playback error:', error)
    }
  }, [isLoaded, currentHarpType, initializeAudio])

  // Set the harp type (for switching between lever and pedal modes)
  const setHarpType = useCallback(async (type: HarpType) => {
    if (type !== currentHarpType) {
      console.log(`Switching to ${type} harp`)
      setCurrentHarpType(type)

      // Initialize the new harp type if audio is already started
      if (isAudioStarted) {
        await initializeAudio(type)
      }
    }
  }, [currentHarpType, isAudioStarted, initializeAudio])

  // Stop all notes
  const stopAllNotes = useCallback(() => {
    stopHarpNotes()
  }, [])

  return {
    playNote,
    playGlissando,
    stopAllNotes,
    isLoaded,
    isAudioStarted,
    initializeAudio,
    setHarpType,
    currentHarpType
  }
}