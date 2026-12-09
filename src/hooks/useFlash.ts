import { useCallback, useEffect, useRef, useState } from 'react'

/** A short-lived confirmation message ("Copied"), cleared automatically. */
export function useFlash(duration = 2200): [string, (message: string) => void] {
  const [message, setMessage] = useState('')
  const timer = useRef<number>()

  const flash = useCallback((text: string) => {
    window.clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), duration)
  }, [duration])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return [message, flash]
}
