import React, { useEffect, useRef } from 'react'
import './LeverHarpDiagram.css'
import { LeverHarpString } from '../types'
import { calculateLeverHarpPitch } from '../utils/musicTheory'

interface LeverHarpDiagramProps {
  strings: LeverHarpString[]
  highlightedString?: number | null
  onStringClick?: (stringIndex: number) => void
}

// Fixed position tables for grand staff notation
// Bass clef: G2 = bottom line (step 0)
const BASS_STEPS: Record<string, number> = {
  'C2': -4, // 2 ledger lines below
  'D2': -3, // space below ledger 1
  'E2': -2, // ledger 1 below
  'F2': -1, // space below bottom line
  'G2':  0, // bottom line
  'A2':  1, // space
  'B2':  2, // line
  'C3':  3, // space
  'D3':  4, // line
  'E3':  5, // space
  'F3':  6, // line
  'G3':  7, // space
  'A3':  8, // top line
  'B3':  9  // space above top line
}

// Treble clef: E4 = bottom line (step 0)
const TREBLE_STEPS: Record<string, number> = {
  'C4': -2, // ledger below
  'D4': -1, // space below bottom line
  'E4':  0, // bottom line
  'F4':  1, // space
  'G4':  2, // line
  'A4':  3, // space
  'B4':  4, // line
  'C5':  5, // space
  'D5':  6, // line
  'E5':  7, // space
  'F5':  8, // top line
  'G5':  9, // space above top line
  'A5': 10, // ledger 1 above
  'B5': 11, // space
  'C6': 12, // ledger 2 above
  'D6': 13, // space
  'E6': 14, // ledger 3 above
  'F6': 15, // space
  'G6': 16, // ledger 4 above
  'A6': 17  // space above ledger 4
}

const LeverHarpDiagram: React.FC<LeverHarpDiagramProps> = ({ strings, highlightedString, onStringClick }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [themeUpdate, setThemeUpdate] = React.useState(0)

  // Store click regions for each note
  const noteRegions = useRef<{ stringIndex: number; x: number; y: number; width: number; height: number }[]>([])

  // Watch for theme changes
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setThemeUpdate(prev => prev + 1)
    })

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Get device pixel ratio for sharp rendering
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    const width = rect.width
    const height = rect.height

    // Set actual size in memory
    canvas.width = width * dpr
    canvas.height = height * dpr

    // Scale context to match device pixel ratio
    ctx.scale(dpr, dpr)

    // Clear canvas
    ctx.clearRect(0, 0, width, height)

    // Get colors from CSS variables
    const computedStyle = getComputedStyle(document.documentElement)
    const theme = document.documentElement.getAttribute('data-theme') || 'light'

    // Get CSS variables with fallbacks
    let staffBg = computedStyle.getPropertyValue('--staff-bg').trim()
    let staffLines = computedStyle.getPropertyValue('--staff-lines').trim()
    let noteColor = computedStyle.getPropertyValue('--note').trim()
    let mutedColor = computedStyle.getPropertyValue('--muted').trim()

    // Fallback values if CSS variables are not set
    if (!staffBg) {
      staffBg = theme === 'dark' ? '#0f1115' : '#ffffff'
    }
    if (!staffLines) {
      staffLines = theme === 'dark' ? '#f2f4f8' : '#000000'
    }
    if (!noteColor) {
      noteColor = theme === 'dark' ? '#f2f4f8' : '#000000'
    }
    if (!mutedColor) {
      mutedColor = theme === 'dark' ? '#a8b0ba' : '#5b6066'
    }

    // Fill background with staff background color
    ctx.fillStyle = staffBg
    ctx.fillRect(0, 0, width, height)

    // Set up drawing properties
    ctx.strokeStyle = staffLines
    ctx.fillStyle = noteColor
    ctx.lineWidth = 1

    const leftMargin = 80
    const rightMargin = 20
    const availableWidth = width - leftMargin - rightMargin
    const noteSpacing = availableWidth / strings.length

    // Clear note regions for new drawing
    noteRegions.current = []
    
    // Single continuous staff
    const staffTop = 80
    const staffLineSpacing = 10
    
    // Draw continuous staff lines
    ctx.strokeStyle = staffLines
    ctx.lineWidth = 1
    for (let i = 0; i < 5; i++) {
      const y = staffTop + (i * staffLineSpacing)
      ctx.beginPath()
      ctx.moveTo(leftMargin - 10, y)
      ctx.lineTo(width - rightMargin, y)
      ctx.stroke()
    }
    
    // Draw clefs first
    // Bass clef for strings 1-14 (C2-B3)
    ctx.font = '30px serif'
    ctx.fillStyle = noteColor
    ctx.fillText('𝄢', leftMargin - 60, staffTop + 25)

    // Treble clef for strings 15-34 (C4-A6)
    // Position it between string 13 (B3) and string 14 (C4)
    const trebleClefX = leftMargin + (14 * noteSpacing)
    ctx.fillText('𝄞', trebleClefX, staffTop + 25)

    // Draw notes for all strings
    strings.forEach((string, stringIndex) => {
      const x = leftMargin + (stringIndex * noteSpacing) + (noteSpacing / 2)

      // Get the actual pitch based on lever state
      const { note: actualNote } = calculateLeverHarpPitch(string)
      const octave = string.octave

      // Extract base note and accidental
      const baseNote = actualNote.replace(/[♯♭b#]/g, '')
      const hasSharp = actualNote.includes('♯') || actualNote.includes('#')
      const hasFlat = actualNote.includes('♭') || actualNote.includes('b')
      
      // Use fixed position tables - no computation
      // Strings 0-13 (C2-B3) use bass clef
      // Strings 14-33 (C4-A6) use treble clef
      const currentClef = stringIndex < 14 ? 'bass' : 'treble'
      const noteKey = `${baseNote}${octave}`

      let step: number
      if (currentClef === 'bass') {
        step = BASS_STEPS[noteKey]
        if (step === undefined) {
          console.error(`Note ${noteKey} not found in bass clef table`)
          return
        }
      } else {
        step = TREBLE_STEPS[noteKey]
        if (step === undefined) {
          console.error(`Note ${noteKey} not found in treble clef table`)
          return
        }
      }

      // Convert step to y position
      // Staff has 5 lines with spacing of staffLineSpacing
      // Bottom line is at position 4, top line at position 0
      // Each step is half a line spacing
      const yPos = 4 - (step * 0.5)
      
      const y = staffTop + (yPos * staffLineSpacing)

      // Store click region
      const regionSize = 20
      noteRegions.current.push({
        stringIndex,
        x: x - regionSize/2,
        y: y - regionSize/2,
        width: regionSize,
        height: regionSize
      })

      // Highlight if needed
      if (highlightedString === stringIndex) {
        ctx.save()
        ctx.fillStyle = 'rgba(156, 106, 222, 0.3)'
        ctx.beginPath()
        ctx.arc(x, y, 15, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      
      // Draw accidental if needed
      if (hasSharp || hasFlat) {
        ctx.save()
        ctx.font = '14px sans-serif'
        ctx.fillStyle = highlightedString === stringIndex ? '#9c6ade' : noteColor
        const accidental = hasSharp ? '♯' : '♭'
        ctx.fillText(accidental, x - 12, y + 5)
        ctx.restore()
      }
      
      // Draw note head
      ctx.save()
      ctx.fillStyle = highlightedString === stringIndex ? '#9c6ade' : noteColor
      ctx.beginPath()
      ctx.ellipse(x, y, 5, 3.5, -20 * Math.PI / 180, 0, 2 * Math.PI)
      ctx.fill()
      ctx.restore()
      
      // Draw stem
      ctx.strokeStyle = highlightedString === stringIndex ? '#9c6ade' : noteColor
      ctx.beginPath()
      if (yPos <= 2.5) {
        // Stem down for high notes
        ctx.moveTo(x - 5, y)
        ctx.lineTo(x - 5, y + 25)
      } else {
        // Stem up for low notes
        ctx.moveTo(x + 5, y)
        ctx.lineTo(x + 5, y - 25)
      }
      ctx.stroke()
      
      // Draw ledger lines if needed
      ctx.strokeStyle = staffLines
      // Ledger lines are needed when step is on even numbers outside 0-8 range
      // For bass: steps <= -2 (below) or >= 10 (above)
      // For treble: steps <= -2 (below) or >= 10 (above)
      if (step <= -2) {
        // Ledger lines below staff
        for (let ledgerStep = -2; ledgerStep >= step; ledgerStep -= 2) {
          const ledgerYPos = 4 - (ledgerStep * 0.5)
          const ledgerY = staffTop + (ledgerYPos * staffLineSpacing)
          ctx.beginPath()
          ctx.moveTo(x - 8, ledgerY)
          ctx.lineTo(x + 8, ledgerY)
          ctx.stroke()
        }
      } else if (step >= 10) {
        // Ledger lines above staff
        for (let ledgerStep = 10; ledgerStep <= step; ledgerStep += 2) {
          const ledgerYPos = 4 - (ledgerStep * 0.5)
          const ledgerY = staffTop + (ledgerYPos * staffLineSpacing)
          ctx.beginPath()
          ctx.moveTo(x - 8, ledgerY)
          ctx.lineTo(x + 8, ledgerY)
          ctx.stroke()
        }
      }
      
      // Draw string number below staff
      ctx.save()
      ctx.font = '8px sans-serif'
      ctx.fillStyle = mutedColor
      ctx.textAlign = 'center'
      ctx.fillText(`${stringIndex + 1}`, x, staffTop + 70)
      ctx.restore()
    })
    
    // Draw title
    ctx.save()
    ctx.font = '14px sans-serif'
    ctx.fillStyle = mutedColor
    ctx.textAlign = 'center'
    ctx.fillText('Lever Harp (34 strings: C2-A6)', width / 2, 20)
    ctx.restore()
    
  }, [strings, highlightedString, themeUpdate])

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onStringClick) return

    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // Check which note was clicked
    for (const region of noteRegions.current) {
      if (x >= region.x && x <= region.x + region.width &&
          y >= region.y && y <= region.y + region.height) {
        onStringClick(region.stringIndex)
        break
      }
    }
  }

  return (
    <div className="lever-harp-diagram">
      <canvas
        ref={canvasRef}
        className="lever-diagram-canvas"
        style={{ width: '100%', height: window.innerWidth >= 769 ? '250px' : '400px', cursor: onStringClick ? 'pointer' : 'default' }}
        onClick={handleCanvasClick}
      />
    </div>
  )
}

export default LeverHarpDiagram