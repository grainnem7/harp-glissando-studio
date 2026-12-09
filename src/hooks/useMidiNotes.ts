import { useEffect, useState } from 'react'

// The parts of the Web MIDI API used here (not in every TypeScript DOM library)
interface MidiMessage { data: Uint8Array | null }
interface MidiInput { onmidimessage: ((message: MidiMessage) => void) | null }
interface MidiAccess {
  inputs: { forEach: (callback: (input: MidiInput) => void) => void; size: number }
  onstatechange: (() => void) | null
}

type MidiNavigator = Navigator & { requestMIDIAccess?: () => Promise<MidiAccess> }

export const midiSupported = (): boolean =>
  typeof navigator !== 'undefined' && typeof (navigator as MidiNavigator).requestMIDIAccess === 'function'

export type MidiState = 'off' | 'waiting' | 'listening' | 'no-device' | 'blocked'

/**
 * While enabled, calls `onNote` with the pitch class (0 = C) of every key
 * pressed on a connected MIDI keyboard.
 */
export function useMidiNotes(enabled: boolean, onNote: (pitchClass: number) => void): MidiState {
  const [state, setState] = useState<MidiState>('off')

  useEffect(() => {
    if (!enabled) {
      setState('off')
      return
    }
    const request = (navigator as MidiNavigator).requestMIDIAccess
    if (!request) {
      setState('blocked')
      return
    }

    let access: MidiAccess | null = null
    let cancelled = false
    setState('waiting')

    const listen = () => {
      if (!access) return
      access.inputs.forEach(input => {
        input.onmidimessage = message => {
          const data = message.data
          // Note-on with a velocity above zero
          if (data && (data[0] & 0xf0) === 0x90 && data[2] > 0) onNote(data[1] % 12)
        }
      })
      setState(access.inputs.size > 0 ? 'listening' : 'no-device')
    }

    request.call(navigator)
      .then(granted => {
        if (cancelled) return
        access = granted
        access.onstatechange = listen
        listen()
      })
      .catch(() => {
        if (!cancelled) setState('blocked')
      })

    return () => {
      cancelled = true
      if (access) {
        access.onstatechange = null
        access.inputs.forEach(input => {
          input.onmidimessage = null
        })
      }
    }
  }, [enabled, onNote])

  return state
}
