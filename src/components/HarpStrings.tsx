import { useState, useRef, useEffect, PointerEvent as ReactPointerEvent } from 'react'
import './HarpStrings.css'
import { HarpString, PedalPositions } from '../types'
import { generateHarpStrings, HarpRange, applyPedalToNote } from '../utils/musicTheory'

interface HarpStringsProps {
  range: HarpRange
  pedalPositions: PedalPositions
  onStringPlay: (note: string, octave: number) => void
  onGlissando: (notes: Array<{note: string, octave: number}>) => void
  hoverMode?: boolean
  isWebcamMode?: boolean
  fingertipPositions?: Array<{ x: number; y: number; finger: string; hand: 'left' | 'right'; confidence?: number }>
}

function HarpStrings({
  range,
  pedalPositions,
  onStringPlay,
  onGlissando: _onGlissando,
  hoverMode = false,
  isWebcamMode = false,
  fingertipPositions
}: HarpStringsProps) {
  const [strings, setStrings] = useState<HarpString[]>(() => generateHarpStrings(range))
  const [activeStrings, setActiveStrings] = useState<Set<number>>(new Set())
  const containerRef = useRef<HTMLDivElement>(null)
  const isPointerDownRef = useRef(false)
  const lastPlayedStringRef = useRef<number>(-1)
  const touchMapRef = useRef<Map<number, number>>(new Map()) // pointerId -> stringIndex

  useEffect(() => {
    setStrings(generateHarpStrings(range))
    setActiveStrings(new Set())
  }, [range])

  // Webcam fingertip position tracking - improved accuracy
  const [lastFingertipPositions, setLastFingertipPositions] = useState<Map<string, number>>(new Map())
  const [lastPlayedByFinger, setLastPlayedByFinger] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    if (!isWebcamMode || !fingertipPositions || !containerRef.current) return

    const container = containerRef.current
    const containerRect = container.getBoundingClientRect()
    const totalStrings = strings.length
    const stringSpacing = containerRect.width / (totalStrings + 1)

    fingertipPositions.forEach(fingertip => {
      const fingerId = `${fingertip.hand}_${fingertip.finger}`
      const lastX = lastFingertipPositions.get(fingerId)

      // Improved string index calculation with proper spacing
      const getStringIndexFromX = (x: number) => {
        // Convert screen coordinates to container-relative coordinates
        const relativeX = x - containerRect.left

        // Find the closest string using the same logic as movement-to-music-ai
        for (let i = 0; i < totalStrings; i++) {
          const stringX = stringSpacing * (i + 1)
          if (Math.abs(relativeX - stringX) < stringSpacing * 0.5) {
            return i
          }
        }
        return -1
      }

      const currentStringIndex = getStringIndexFromX(fingertip.x)
      const lastStringIndex = lastX !== undefined ? getStringIndexFromX(lastX) : -1

      if (currentStringIndex !== -1) {
        const lastPlayedForFinger = lastPlayedByFinger.get(fingerId)

        // Single string pluck (no movement or same string)
        if (lastStringIndex === -1 || currentStringIndex === lastStringIndex) {
          // Only play if this finger just moved to this string (wasn't on it before)
          if (lastPlayedForFinger !== currentStringIndex) {
            console.log(`Playing single string: ${currentStringIndex} (${fingertip.hand} ${fingertip.finger})`)
            playString(currentStringIndex)
            setLastPlayedByFinger(prev => new Map(prev).set(fingerId, currentStringIndex))
          }
        }
        // Glissando (moved to a different string)
        else if (lastStringIndex !== -1 && currentStringIndex !== lastStringIndex) {
          const isMovingRight = currentStringIndex > lastStringIndex

          console.log(`Glissando from ${lastStringIndex} to ${currentStringIndex} (${fingertip.hand} ${fingertip.finger})`)

          // Play each string in order (excluding the starting position)
          let noteDelay = 0

          if (isMovingRight) {
            // Moving right: play from lastStringIndex+1 to currentStringIndex
            for (let i = lastStringIndex + 1; i <= currentStringIndex; i++) {
              setTimeout(() => {
                playString(i)
              }, noteDelay)
              noteDelay += 15 // 15ms between notes for faster glissando
            }
          } else {
            // Moving left: play from lastStringIndex-1 down to currentStringIndex
            for (let i = lastStringIndex - 1; i >= currentStringIndex; i--) {
              setTimeout(() => {
                playString(i)
              }, noteDelay)
              noteDelay += 15 // 15ms between notes for faster glissando
            }
          }

          setLastPlayedByFinger(prev => new Map(prev).set(fingerId, currentStringIndex))
        }
      } else {
        // Finger is not over any string - clear its last played string
        setLastPlayedByFinger(prev => {
          const newMap = new Map(prev)
          newMap.delete(fingerId)
          return newMap
        })
      }

      setLastFingertipPositions(prev => new Map(prev).set(fingerId, fingertip.x))
    })
  }, [fingertipPositions, isWebcamMode, strings.length, lastFingertipPositions, lastPlayedByFinger])

  const getActualNoteName = (string: HarpString): string => {
    const { note } = applyPedalToNote(string.note, string.octave, pedalPositions)
    return `${note}${string.octave}`
  }

  const getStringIndexFromElement = (element: Element | null): number => {
    if (!element) return -1
    
    // Check if the element is a harp string or its child
    const stringElement = element.closest('.harp-string')
    if (!stringElement) return -1
    
    // Find the index by iterating through all string elements
    const allStrings = containerRef.current?.querySelectorAll('.harp-string')
    if (!allStrings) return -1
    
    return Array.from(allStrings).indexOf(stringElement)
  }


  const playString = (stringIndex: number) => {
    if (stringIndex < 0 || stringIndex >= strings.length) return
    
    const string = strings[stringIndex]
    setActiveStrings(prev => new Set(prev).add(stringIndex))
    onStringPlay(string.note, string.octave)
    
    setTimeout(() => {
      setActiveStrings(prev => {
        const newSet = new Set(prev)
        newSet.delete(stringIndex)
        return newSet
      })
    }, 50) // Ultra short visual feedback for maximum responsiveness
  }

  const handlePointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    
    // In hover mode, don't handle pointer down for mouse (only touch devices)
    if (hoverMode && e.pointerType === 'mouse') {
      return
    }
    
    // Get the element under the pointer
    const element = document.elementFromPoint(e.clientX, e.clientY)
    const stringIndex = getStringIndexFromElement(element)
    
    if (stringIndex >= 0) {
      isPointerDownRef.current = true
      touchMapRef.current.set(e.pointerId, stringIndex)
      lastPlayedStringRef.current = stringIndex
      playString(stringIndex)
      
      // Capture pointer for consistent tracking
      if (e.currentTarget && 'setPointerCapture' in e.currentTarget) {
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId)
      }
    }
  }

  const handlePointerMove = (e: ReactPointerEvent) => {
    e.preventDefault()
    
    if (!isPointerDownRef.current) return
    
    // Get the element under the pointer
    const element = document.elementFromPoint(e.clientX, e.clientY)
    const stringIndex = getStringIndexFromElement(element)
    
    if (stringIndex >= 0) {
      const previousIndex = touchMapRef.current.get(e.pointerId)
      
      // If we've moved to a different string
      if (previousIndex !== stringIndex) {
        touchMapRef.current.set(e.pointerId, stringIndex)
        
        // Play all strings between previous and current
        if (previousIndex !== undefined && previousIndex >= 0) {
          const direction = stringIndex > previousIndex ? 1 : -1
          
          // Play in the correct order
          if (direction === 1) {
            for (let i = previousIndex + 1; i <= stringIndex; i++) {
              playString(i)
            }
          } else {
            for (let i = previousIndex - 1; i >= stringIndex; i--) {
              playString(i)
            }
          }
        } else {
          playString(stringIndex)
        }
        
        lastPlayedStringRef.current = stringIndex
      }
    }
  }

  const handlePointerUp = (e: ReactPointerEvent) => {
    e.preventDefault()
    
    // Remove from touch map
    touchMapRef.current.delete(e.pointerId)
    
    // Release pointer capture
    if (e.currentTarget && 'releasePointerCapture' in e.currentTarget) {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId)
    }
    
    // Clean up the state if no more touches
    if (touchMapRef.current.size === 0) {
      isPointerDownRef.current = false
      lastPlayedStringRef.current = -1
    }
  }

  return (
    <div 
      className="harp-strings-container"
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="strings-wrapper">
        {strings.map((string, index) => (
          <div
            key={index}
            className={`harp-string ${string.color} ${activeStrings.has(index) ? 'active' : ''}`}
            onMouseEnter={hoverMode ? () => playString(index) : undefined}
          >
            <div className="string-line" />
            {(index === 0 || index === strings.length - 1 || index % 7 === 0) && (
              <div className="string-label">
                {getActualNoteName(string)}
              </div>
            )}
          </div>
        ))}

        {/* Fingertip position indicators in webcam mode */}
        {isWebcamMode && fingertipPositions && containerRef.current && fingertipPositions.map((fingertip, index) => {
          const container = containerRef.current!
          const containerRect = container.getBoundingClientRect()
          const relativeX = fingertip.x - containerRect.left
          const relativeY = fingertip.y - containerRect.top

          // Color coding for different fingers
          const getFingerColor = (finger: string) => {
            switch (finger) {
              case 'thumb': return '#FFD93D'   // Yellow
              case 'index': return '#6BCF7F'   // Green
              case 'middle': return '#4D96FF'  // Blue
              case 'ring': return '#9B59B6'    // Purple
              case 'pinky': return '#FF6B6B'   // Red
              default: return '#FFF'           // White
            }
          }

          return (
            <div
              key={`finger-${index}`}
              style={{
                position: 'absolute',
                left: `${relativeX}px`,
                top: `${relativeY}px`,
                transform: 'translate(-50%, -50%)',
                zIndex: 1000,
                pointerEvents: 'none'
              }}
            >
              {/* Fingertip indicator dot */}
              <div
                className="wrist-indicator"
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: getFingerColor(fingertip.finger),
                  border: '2px solid white',
                  boxShadow: '0 0 8px rgba(0,0,0,0.4)',
                }}
              />

              {/* Fingertip label */}
              <div
                style={{
                  position: 'absolute',
                  top: '16px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: 'rgba(0, 0, 0, 0.9)',
                  color: 'white',
                  padding: '1px 4px',
                  borderRadius: '3px',
                  fontSize: '8px',
                  fontWeight: 'bold',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
                }}
              >
                {fingertip.hand.toUpperCase()}<br/>
                {fingertip.finger.toUpperCase()}
                {fingertip.confidence && (
                  <div style={{ fontSize: '7px', opacity: 0.8 }}>
                    {Math.round(fingertip.confidence * 100)}%
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="glissando-trail" />
    </div>
  )
}

export default HarpStrings