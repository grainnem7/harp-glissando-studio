import { useState, useEffect } from 'react'
import './App.css'
import HarpStrings from './components/HarpStrings'
import LeverHarpStrings from './components/LeverHarpStrings'
import HarpPedalDiagram from './components/HarpPedalDiagram'
import LeverHarpDiagram from './components/LeverHarpDiagram'
import RangeSelector from './components/RangeSelector'
import LoadingScreen from './components/LoadingScreen'
import ScaleDisplay from './components/ScaleDisplay'
import WorkingScoreEditor from './components/WorkingScoreEditor'
import VexFlowInteractiveEditor from './components/VexFlowInteractiveEditor'
import { PedalPositions, PedalNote, PedalPosition, HarpMode, LeverHarpString } from './types'
import { useAudioEngine } from './hooks/useAudioEngine'
import { HarpRange, generateLeverHarpStrings } from './utils/musicTheory'

const initialPedals: PedalPositions = {
  D: 'natural',
  C: 'natural',
  B: 'natural',
  E: 'natural',
  F: 'natural',
  G: 'natural',
  A: 'natural'
}

type ViewMode = 'harp' | 'score' | 'vexflow'

function App() {
  const [pedalPositions, setPedalPositions] = useState<PedalPositions>(initialPedals)
  const [currentRange, setCurrentRange] = useState<HarpRange>('middle') // Start with middle range for better mobile experience
  const [isHoverMode, setIsHoverMode] = useState(false)
  const [currentPresetName, setCurrentPresetName] = useState<string>('C Major')
  const [highlightedPedal, setHighlightedPedal] = useState<PedalNote | null>(null)
  const [harpMode, setHarpMode] = useState<HarpMode>('pedal')
  const [leverHarpStrings, setLeverHarpStrings] = useState<LeverHarpString[]>(() => generateLeverHarpStrings())
  const [viewMode, setViewMode] = useState<ViewMode>('harp')
  const audioEngine = useAudioEngine()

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
    setPedalPositions(prev => ({
      ...prev,
      [pedal]: position
    }))
    setCurrentPresetName('Custom')
    
    // Highlight the pedal when it's changed from the scale display
    setHighlightedPedal(pedal)
    setTimeout(() => setHighlightedPedal(null), 1000)
  }

  const handleStringPlay = (note: string, octave: number, frequency?: number) => {
    if (frequency !== undefined) {
      // Lever harp mode - use direct frequency
      audioEngine.playNote(note, octave, frequency)
    } else {
      // Pedal harp mode - use pedal positions
      audioEngine.playNote(note, octave, pedalPositions)
    }
  }

  const handleGlissando = (notes: Array<{note: string, octave: number, frequency?: number}>) => {
    if (harpMode === 'lever') {
      // Lever harp mode - frequencies are included in notes
      audioEngine.playGlissando(notes)
    } else {
      // Pedal harp mode - use pedal positions
      audioEngine.playGlissando(notes, pedalPositions)
    }
  }

  return (
    <div className="app">
      {/* <LoadingScreen
        isLoading={!audioEngine.isLoaded}
      /> */}

      <div className="app-header">
        <h1 className="app-title">Harp Glissando Studio</h1>

        {/* VexFlow Editor Button */}
        <a
          href="/vexflow-editor.html"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            position: 'absolute',
            top: '60px',
            right: '10px',
            padding: '8px 15px',
            background: '#9c27b0',
            color: 'white',
            textDecoration: 'none',
            borderRadius: '5px',
            fontSize: '14px',
            fontWeight: 'bold',
            zIndex: 100,
            boxShadow: '0 2px 5px rgba(0,0,0,0.2)'
          }}
        >
          VexFlow Editor ↗
        </a>

        <div className="header-controls">
          {/* View Mode Toggle */}
          <div className="view-mode-toggle">
            <button
              className={`mode-btn ${viewMode === 'harp' ? 'active' : ''}`}
              onClick={() => setViewMode('harp')}
            >
              Harp View
            </button>
            <button
              className={`mode-btn ${viewMode === 'score' ? 'active' : ''}`}
              onClick={() => setViewMode('score')}
            >
              Score Editor
            </button>
            <button
              className={`mode-btn ${viewMode === 'vexflow' ? 'active' : ''}`}
              onClick={() => setViewMode('vexflow')}
              style={{ background: viewMode === 'vexflow' ? '#9c27b0' : undefined }}
            >
              VexFlow
            </button>
          </div>

          {/* Harp Mode Toggle - only show in harp view */}
          {viewMode === 'harp' && (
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
          )}
          
          {/* Only show range selector for pedal harp in harp view */}
          {viewMode === 'harp' && harpMode === 'pedal' && (
            <RangeSelector
              currentRange={currentRange}
              onRangeChange={setCurrentRange}
            />
          )}

          {/* Show hover toggle only on desktop in harp view */}
          {viewMode === 'harp' && window.innerWidth >= 768 && (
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
      
      {viewMode === 'harp' ? (
        <>
          <div className="main-content">
            {harpMode === 'pedal' ? (
              <HarpStrings
                range={currentRange}
                pedalPositions={pedalPositions}
                onStringPlay={handleStringPlay}
                onGlissando={handleGlissando}
                hoverMode={isHoverMode}
              />
            ) : (
              <LeverHarpStrings
                onStringPlay={handleStringPlay}
                onGlissando={handleGlissando}
                hoverMode={isHoverMode}
                onStringsChange={setLeverHarpStrings}
              />
            )}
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
              />
            </div>
          )}
        </>
      ) : viewMode === 'vexflow' ? (
        <VexFlowInteractiveEditor />
      ) : (
        <WorkingScoreEditor />
      )}
    </div>
  )
}

export default App