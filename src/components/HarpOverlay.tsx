import React, { useState, useEffect, memo } from 'react'
import { PedalPositions } from '../types'
import { RANGES } from '../utils/musicTheory'
import './HarpOverlay.css'

interface HarpOverlayProps {
  width: number
  height: number
  fingertipPositions?: Array<{ x: number; y: number }>
  onStringPlucked?: (note: string, octave: number) => void
  pedalPositions: PedalPositions
  currentRange: 'upper' | 'middle' | 'lower' | 'full'
}

// Get the note and octave from a string index
const getStringInfo = (stringIndex: number, range: 'upper' | 'middle' | 'lower' | 'full'): { note: string; octave: number } => {
  const rangeInfo = RANGES[range]
  const totalStrings = rangeInfo.endOctave * 7 - rangeInfo.startOctave * 7 + (rangeInfo.endNote - rangeInfo.startNote) + 1
  const actualIndex = totalStrings - 1 - stringIndex // Reverse for visual display

  const stringPosition = rangeInfo.startOctave * 7 + rangeInfo.startNote + actualIndex
  const octave = Math.floor(stringPosition / 7)
  const noteIndex = stringPosition % 7

  const notes = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
  return { note: notes[noteIndex], octave }
}

const HarpOverlay: React.FC<HarpOverlayProps> = memo(({
  width,
  height,
  fingertipPositions,
  onStringPlucked,
  pedalPositions,
  currentRange
}) => {
  const [lastFingertipX, setLastFingertipX] = useState<number[]>([])
  const [vibratingStrings, setVibratingStrings] = useState<Set<number>>(new Set())
  const [lastPlayedString, setLastPlayedString] = useState<number[]>([])

  const rangeInfo = RANGES[currentRange]
  const totalStrings = rangeInfo.endOctave * 7 - rangeInfo.startOctave * 7 + (rangeInfo.endNote - rangeInfo.startNote) + 1
  const stringSpacing = width / (totalStrings + 1)

  // Get string color based on note
  const getStringColor = (note: string): string => {
    if (note === 'C') return '#ff0000' // Red for C strings
    if (note === 'F') return '#000080' // Navy blue for F strings
    return '#ffffff' // White for all other strings
  }

  // Get actual note with pedal modifications
  const getActualNote = (baseNote: string): string => {
    const pedalPosition = pedalPositions[baseNote as keyof PedalPositions] || 'natural'

    let modifier = ''
    if (pedalPosition === 'flat') modifier = '♭'
    else if (pedalPosition === 'sharp') modifier = '#'

    return `${baseNote}${modifier}`
  }

  // Check for string collisions with fingertips/wrists
  useEffect(() => {
    if (!onStringPlucked || !fingertipPositions) return

    fingertipPositions.forEach((fingertip, fingerIndex) => {
      const lastX = lastFingertipX[fingerIndex]

      if (lastX === undefined) {
        setLastFingertipX(prev => {
          const newArr = [...prev]
          newArr[fingerIndex] = fingertip.x
          return newArr
        })
        return
      }

      // Find the string index for current and last position
      const getStringIndex = (x: number) => {
        for (let i = 0; i < totalStrings; i++) {
          const stringX = stringSpacing * (i + 1)
          if (Math.abs(x - stringX) < stringSpacing * 0.5) {
            return i
          }
        }
        return -1
      }

      const currentStringIndex = getStringIndex(fingertip.x)
      const lastStringIndex = getStringIndex(lastX)

      // If we're over a string
      if (currentStringIndex !== -1) {
        // Only play if we just moved to this string
        if (lastStringIndex !== currentStringIndex || lastPlayedString[fingerIndex] !== currentStringIndex) {
          const stringInfo = getStringInfo(currentStringIndex, currentRange)
          onStringPlucked(stringInfo.note, stringInfo.octave)

          setLastPlayedString(prev => {
            const newArr = [...prev]
            newArr[fingerIndex] = currentStringIndex
            return newArr
          })

          // Visual feedback
          setVibratingStrings(prev => new Set(prev).add(currentStringIndex))
          setTimeout(() => {
            setVibratingStrings(prev => {
              const next = new Set(prev)
              next.delete(currentStringIndex)
              return next
            })
          }, 500)
        }

        // Glissando effect - play intermediate strings
        if (lastStringIndex !== -1 && Math.abs(currentStringIndex - lastStringIndex) > 1) {
          const start = Math.min(lastStringIndex, currentStringIndex)
          const end = Math.max(lastStringIndex, currentStringIndex)

          let noteDelay = 0
          for (let i = start + 1; i < end; i++) {
            const stringInfo = getStringInfo(i, currentRange)
            setTimeout(() => {
              onStringPlucked(stringInfo.note, stringInfo.octave)

              // Visual feedback
              setVibratingStrings(prev => new Set(prev).add(i))
              setTimeout(() => {
                setVibratingStrings(prev => {
                  const next = new Set(prev)
                  next.delete(i)
                  return next
                })
              }, 500)
            }, noteDelay)

            noteDelay += 25 // 25ms between notes for glissando
          }
        }
      } else {
        // Clear last played string if finger is not over any string
        setLastPlayedString(prev => {
          const newArr = [...prev]
          newArr[fingerIndex] = -1
          return newArr
        })
      }

      setLastFingertipX(prev => {
        const newArr = [...prev]
        newArr[fingerIndex] = fingertip.x
        return newArr
      })
    })
  }, [fingertipPositions, onStringPlucked, currentRange, pedalPositions, stringSpacing, totalStrings, lastFingertipX, lastPlayedString])

  const strings = []
  for (let i = 0; i < totalStrings; i++) {
    const stringInfo = getStringInfo(i, currentRange)
    const x = stringSpacing * (i + 1)
    const color = getStringColor(stringInfo.note)
    const isVibrating = vibratingStrings.has(i)

    strings.push(
      <g key={i}>
        <line
          x1={x}
          y1={50}
          x2={x}
          y2={height - 60}
          stroke={color}
          strokeWidth={isVibrating ? 3 : 2}
          opacity={0.7}
          className={isVibrating ? 'vibrating' : ''}
        />
        <text
          x={x}
          y={height - 40}
          textAnchor="middle"
          fill={color}
          fontSize="10"
          opacity={0.8}
        >
          {getActualNote(stringInfo.note)}{stringInfo.octave}
        </text>
      </g>
    )
  }

  return (
    <div className="harp-overlay" style={{ width, height }}>
      <svg width={width} height={height} className="harp-strings-svg">
        {strings}

        {/* Draw fingertip positions */}
        {fingertipPositions?.map((pos, index) => (
          <circle
            key={index}
            cx={pos.x}
            cy={pos.y}
            r={10}
            fill="#00ff00"
            opacity={0.6}
          />
        ))}
      </svg>
    </div>
  )
})

HarpOverlay.displayName = 'HarpOverlay'

export default HarpOverlay