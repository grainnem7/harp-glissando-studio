import { useState, useEffect, useRef } from 'react'
import './styles/theme.css'
import './App.css'
import { ThemeProvider } from './theme/ThemeProvider'
import { ThemeToggle } from './components/ThemeToggle'
import HarpStrings from './components/HarpStrings'
import LeverHarpStrings from './components/LeverHarpStrings'
import WebcamCapture from './components/WebcamCapture'
import HarpPedalDiagram from './components/HarpPedalDiagram'
import LeverHarpDiagram from './components/LeverHarpDiagram'
import RangeSelector from './components/RangeSelector'
import LoadingScreen from './components/LoadingScreen'
import ScaleDisplay from './components/ScaleDisplay'
import { PedalPositions, PedalNote, PedalPosition, HarpMode, LeverHarpString } from './types'
import { useAudioEngine } from './hooks/useAudioEngine'
import { usePoseDetection } from './hooks/usePoseDetection'
import { useHandDetection } from './hooks/useHandDetection'
import { HarpRange, generateLeverHarpStrings } from './utils/musicTheory'
import { findMatchingPreset } from './services/presetLibrary'

const initialPedals: PedalPositions = {
  D: 'natural',
  C: 'natural',
  B: 'natural',
  E: 'natural',
  F: 'natural',
  G: 'natural',
  A: 'natural'
}

function AppContent() {
  const [pedalPositions, setPedalPositions] = useState<PedalPositions>(initialPedals)
  const [currentRange, setCurrentRange] = useState<HarpRange>('middle') // Start with middle range for better mobile experience
  const [isHoverMode, setIsHoverMode] = useState(false)
  const [currentPresetName, setCurrentPresetName] = useState<string>(() => {
    // Check if initial pedals match a preset
    const matchingPreset = findMatchingPreset(initialPedals)
    return matchingPreset || 'C Major'
  })
  const [highlightedPedal, setHighlightedPedal] = useState<PedalNote | null>(null)
  const [harpMode, setHarpMode] = useState<HarpMode>('pedal')
  const [leverHarpStrings, setLeverHarpStrings] = useState<LeverHarpString[]>(() => generateLeverHarpStrings())
  const [isWebcamMode, setIsWebcamMode] = useState(false)
  const audioEngine = useAudioEngine()
  const webcamRef = useRef<any>(null)
  const { poses, isDetecting: isPoseDetecting, startDetection: startPoseDetection, stopDetection: stopPoseDetection } = usePoseDetection(webcamRef)
  const { hands, isDetecting: isHandDetecting, startDetection: startHandDetection, stopDetection: stopHandDetection, getFingertipPositions } = useHandDetection(webcamRef)

  // Switch harp type when mode changes
  useEffect(() => {
    // Use celtic harp for lever mode, concert harp for pedal mode
    const harpType = harpMode === 'lever' ? 'celtic' : 'concert'
    audioEngine.setHarpType(harpType)
  }, [harpMode, audioEngine])

  // Handle lever toggling
  const handleLeverToggle = (stringIndex: number) => {
    setLeverHarpStrings(prev => {
      const newStrings = [...prev]
      if (newStrings[stringIndex]) {
        newStrings[stringIndex] = {
          ...newStrings[stringIndex],
          leverEngaged: !newStrings[stringIndex].leverEngaged
        }
      }
      return newStrings
    })
  }

  useEffect(() => {
    const preventZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault()
      }
    }
    
    document.addEventListener('touchstart', preventZoom, { passive: false })
    document.addEventListener('touchmove', preventZoom, { passive: false })
    
    return () => {
      document.removeEventListener('touchstart', preventZoom)
      document.removeEventListener('touchmove', preventZoom)
    }
  }, [])

  const handlePedalChange = (pedal: PedalNote, position: PedalPosition) => {
    const newPositions = {
      ...pedalPositions,
      [pedal]: position
    }
    setPedalPositions(newPositions)

    // Check if the new positions match any known preset
    const matchingPreset = findMatchingPreset(newPositions)
    setCurrentPresetName(matchingPreset || 'Custom')

    // Highlight the pedal when it's changed from the scale display
    setHighlightedPedal(pedal)
    setTimeout(() => setHighlightedPedal(null), 1000)
  }

  const handleStringPlay = (note: string, octave: number, frequency?: number) => {
    const harpType = harpMode === 'lever' ? 'celtic' : 'concert'
    if (frequency !== undefined) {
      // Lever harp mode - use direct frequency with celtic harp
      audioEngine.playNote(note, octave, frequency, harpType)
    } else {
      // Pedal harp mode - use pedal positions with concert harp
      audioEngine.playNote(note, octave, pedalPositions, harpType)
    }
  }

  const handleGlissando = (notes: Array<{note: string, octave: number, frequency?: number}>) => {
    const harpType = harpMode === 'lever' ? 'celtic' : 'concert'
    if (harpMode === 'lever') {
      // Lever harp mode - frequencies are included in notes with celtic harp
      audioEngine.playGlissando(notes, undefined, harpType)
    } else {
      // Pedal harp mode - use pedal positions with concert harp
      audioEngine.playGlissando(notes, pedalPositions, harpType)
    }
  }

  return (
    <div className="app">
      <LoadingScreen 
        isLoading={!audioEngine.isLoaded}
        // message={audioEngine.isAudioStarted ? "Loading..." : "Tap to start audio"}
      />
      
      <div className="app-header">
        <h1 className="app-title">Harp Glissando Studio</h1>
        {/* Force reload */}

        <div className="header-controls">
          <div className="header-controls-left">
            {/* Harp Mode Toggle - Always on the left */}
            <div className="harp-mode-toggle">
              <button
                className={`mode-btn ${harpMode === 'pedal' ? 'active' : ''}`}
                onClick={() => setHarpMode('pedal')}
              >
                Pedal Harp
              </button>
              <button
                className={`mode-btn ${harpMode === 'lever' ? 'active' : ''}`}
                onClick={() => setHarpMode('lever')}
              >
                Lever Harp
              </button>
            </div>

            {/* Webcam Mode Toggle */}
            <div className="webcam-toggle">
              <label className="webcam-toggle-container">
                <input
                  type="checkbox"
                  checked={isWebcamMode}
                  onChange={(e) => {
                    setIsWebcamMode(e.target.checked)
                    if (e.target.checked) {
                      startPoseDetection()
                      startHandDetection()
                    } else {
                      stopPoseDetection()
                      stopHandDetection()
                    }
                  }}
                  className="webcam-checkbox"
                />
                <span className="webcam-slider"></span>
                <span className="webcam-label">{isWebcamMode ? 'Webcam' : 'Manual'}</span>
              </label>

              {/* Pose detection status */}
              {isWebcamMode && (
                <div className="pose-detection-status">
                  <div
                    className={`status-indicator ${(isPoseDetecting || isHandDetecting) ? 'active' : 'inactive'}`}
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: (isPoseDetecting || isHandDetecting) ? '#2ed573' : '#ff4757',
                      marginLeft: '8px',
                      animation: (isPoseDetecting || isHandDetecting) ? 'pulse 2s infinite' : 'none'
                    }}
                  />
                  <span style={{ fontSize: '10px', marginLeft: '4px', color: 'var(--text-secondary)' }}>
                    {(isPoseDetecting || isHandDetecting) ? 'TRACKING' : 'INACTIVE'}
                  </span>
                  {getFingertipPositions() && (
                    <span style={{ fontSize: '10px', marginLeft: '8px', color: 'var(--accent-color)' }}>
                      {getFingertipPositions()?.length} FINGER{getFingertipPositions()?.length !== 1 ? 'S' : ''}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Only show range selector for pedal harp */}
            {harpMode === 'pedal' && (
              <RangeSelector
                currentRange={currentRange}
                onRangeChange={setCurrentRange}
              />
            )}
          </div>

          <div className="header-controls-right">
            {/* Theme Toggle */}
            <ThemeToggle />

            {/* Show hover toggle only on desktop */}
            {window.innerWidth >= 768 && (
              <label className="hover-toggle-container">
                <input
                  type="checkbox"
                  checked={isHoverMode}
                  onChange={(e) => setIsHoverMode(e.target.checked)}
                  className="hover-checkbox"
                />
                <span className="hover-slider"></span>
                <span className="hover-label">{isHoverMode ? 'Hover' : 'Click'}</span>
              </label>
            )}
          </div>
        </div>
      </div>
      
      <div className="main-content">
        <div className={`content-wrapper ${isWebcamMode ? 'webcam-mode' : ''}`}>
          {/* Webcam always in background when enabled */}
          {isWebcamMode && (
            <div className="webcam-background">
              <WebcamCapture
                ref={webcamRef}
                poses={poses || undefined}
                pedalPositions={pedalPositions}
                onStringPlay={handleStringPlay}
                fingertipPositions={getFingertipPositions() || undefined}
                currentRange={currentRange as 'full' | 'upper' | 'middle' | 'lower'}
              />
            </div>
          )}

          {/* Regular harp strings always visible */}
          {harpMode === 'pedal' ? (
            <HarpStrings
              range={currentRange}
              pedalPositions={pedalPositions}
              onStringPlay={handleStringPlay}
              onGlissando={handleGlissando}
              hoverMode={isHoverMode}
              isWebcamMode={isWebcamMode}
              fingertipPositions={isWebcamMode ? getFingertipPositions() || undefined : undefined}
            />
          ) : (
            <LeverHarpStrings
              strings={leverHarpStrings}
              onStringPlay={handleStringPlay}
              onGlissando={handleGlissando}
              hoverMode={isHoverMode}
              onStringsChange={setLeverHarpStrings}
            />
          )}
        </div>
      </div>
      
      {harpMode === 'pedal' ? (
        <div className="controls">
          <HarpPedalDiagram 
            pedalPositions={pedalPositions}
            onPedalChange={handlePedalChange}
            onPresetSelect={(pedals, name) => {
              setPedalPositions(pedals)
              if (name) setCurrentPresetName(name)
            }}
            highlightedPedal={highlightedPedal}
          />
          <ScaleDisplay 
            pedalPositions={pedalPositions}
            onPedalChange={handlePedalChange}
            presetName={currentPresetName}
          />
        </div>
      ) : (
        <div className="controls">
          <LeverHarpDiagram
            strings={leverHarpStrings}
            onStringClick={handleLeverToggle}
          />
        </div>
      )}
    </div>
  )
}

function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  )
}

export default App