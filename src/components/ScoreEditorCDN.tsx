import React, { useEffect, useRef, useState, useCallback } from 'react';
import './ScoreEditor.css';

declare global {
  interface Window {
    verovio: any;
  }
}

interface ScoreEditorCDNProps {
  initialMEI?: string;
}

const ScoreEditorCDN: React.FC<ScoreEditorCDNProps> = ({ initialMEI }) => {
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const toolkitRef = useRef<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [meiData, setMeiData] = useState<string>('');
  const [noteCount, setNoteCount] = useState(0);

  // Note input state
  const [selectedPitch, setSelectedPitch] = useState<string>('C');
  const [selectedOctave, setSelectedOctave] = useState<number>(4);
  const [selectedDuration, setSelectedDuration] = useState<string>('4');
  const [selectedAccidental, setSelectedAccidental] = useState<string>('n');

  // Score settings state
  const [keySignature, setKeySignature] = useState<string>('0');
  const [timeSignature, setTimeSignature] = useState<string>('4/4');

  // Default MEI template
  const getDefaultMEI = (keySig: string, timeSig: string, notes: string = '') => {
    const [timeNum, timeDenom] = timeSig.split('/');
    return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <meiHead>
    <fileDesc>
      <titleStmt>
        <title>Harp Glissando Studio Score</title>
      </titleStmt>
    </fileDesc>
  </meiHead>
  <music>
    <body>
      <mdiv>
        <score>
          <scoreDef>
            <staffGrp>
              <staffDef n="1" lines="5" clef.shape="G" clef.line="2" key.sig="${keySig}" meter.count="${timeNum}" meter.unit="${timeDenom}"/>
            </staffGrp>
          </scoreDef>
          <section>
            <measure n="1">
              <staff n="1">
                <layer n="1">
                  ${notes}
                </layer>
              </staff>
            </measure>
          </section>
        </score>
      </mdiv>
    </body>
  </music>
</mei>`;
  };

  // Load Verovio from CDN
  useEffect(() => {
    const loadVerovio = async () => {
      try {
        setIsLoading(true);

        // Check if script already loaded
        if (!window.verovio) {
          // Create and load script
          const script = document.createElement('script');
          script.src = 'https://www.verovio.org/javascript/latest/verovio-toolkit-wasm.js';
          script.async = true;

          await new Promise((resolve, reject) => {
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });

          // Wait for module to initialize
          await new Promise(resolve => setTimeout(resolve, 500));
        }

        // Initialize Verovio
        if (window.verovio && window.verovio.module) {
          const VerovioToolkit = window.verovio.toolkit;
          toolkitRef.current = new VerovioToolkit();

          // Configure options
          toolkitRef.current.setOptions({
            scale: 50,
            pageWidth: 2100,
            pageHeight: 500,
            adjustPageHeight: true,
            footer: 'none',
            header: 'none',
            breaks: 'none',
          });

          // Load initial MEI
          const defaultMEI = initialMEI || getDefaultMEI(keySignature, timeSignature);
          setMeiData(defaultMEI);

          toolkitRef.current.loadData(defaultMEI);
          const svg = toolkitRef.current.renderToSVG(1);

          if (svgContainerRef.current) {
            svgContainerRef.current.innerHTML = svg;
          }
        }

      } catch (error) {
        console.error('Error loading Verovio:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadVerovio();
  }, []);

  // Render score
  const renderScore = useCallback((mei: string) => {
    if (!toolkitRef.current || !svgContainerRef.current) return;

    try {
      toolkitRef.current.loadData(mei);
      const svg = toolkitRef.current.renderToSVG(1);
      svgContainerRef.current.innerHTML = svg;
    } catch (error) {
      console.error('Error rendering score:', error);
    }
  }, []);

  // Add note to MEI
  const addNote = useCallback(() => {
    if (!toolkitRef.current) {
      console.error('Verovio not initialized');
      return;
    }

    // Parse existing notes
    const parser = new DOMParser();
    const meiDoc = parser.parseFromString(meiData, 'text/xml');
    const layerElement = meiDoc.querySelector('layer');
    const existingNotes = layerElement ? layerElement.innerHTML.trim() : '';

    // Create new note element
    const pitchName = selectedPitch.toLowerCase();
    let noteElement = `<note pname="${pitchName}" oct="${selectedOctave}" dur="${selectedDuration}"`;

    // Add accidental if not natural
    if (selectedAccidental !== 'n') {
      const accidMap: { [key: string]: string } = {
        's': 's',
        'f': 'f',
      };
      noteElement += ` accid="${accidMap[selectedAccidental]}"`;
    }

    noteElement += '/>';

    // Combine notes
    const allNotes = existingNotes +
      (existingNotes ? '\n                  ' : '') +
      noteElement;

    // Create new MEI with all notes
    const updatedMEI = getDefaultMEI(keySignature, timeSignature, allNotes);

    setMeiData(updatedMEI);
    setNoteCount(noteCount + 1);
    renderScore(updatedMEI);
  }, [selectedPitch, selectedOctave, selectedDuration, selectedAccidental, meiData, keySignature, timeSignature, noteCount, renderScore]);

  // Add rest
  const addRest = useCallback(() => {
    if (!toolkitRef.current) return;

    // Parse existing notes
    const parser = new DOMParser();
    const meiDoc = parser.parseFromString(meiData, 'text/xml');
    const layerElement = meiDoc.querySelector('layer');
    const existingNotes = layerElement ? layerElement.innerHTML.trim() : '';

    // Create rest element
    const restElement = `<rest dur="${selectedDuration}"/>`;

    // Combine notes
    const allNotes = existingNotes +
      (existingNotes ? '\n                  ' : '') +
      restElement;

    // Create new MEI with all notes
    const updatedMEI = getDefaultMEI(keySignature, timeSignature, allNotes);

    setMeiData(updatedMEI);
    renderScore(updatedMEI);
  }, [selectedDuration, meiData, keySignature, timeSignature, renderScore]);

  // Update score settings
  const updateScoreSettings = useCallback(() => {
    if (!toolkitRef.current) return;

    // Parse existing notes to preserve them
    const parser = new DOMParser();
    const meiDoc = parser.parseFromString(meiData, 'text/xml');
    const layerElement = meiDoc.querySelector('layer');
    const notes = layerElement ? layerElement.innerHTML.trim() : '';

    // Generate new MEI with updated settings
    const newMEI = getDefaultMEI(keySignature, timeSignature, notes);

    setMeiData(newMEI);
    renderScore(newMEI);
  }, [keySignature, timeSignature, meiData, renderScore]);

  // Clear score
  const clearScore = useCallback(() => {
    const newMEI = getDefaultMEI(keySignature, timeSignature);
    setMeiData(newMEI);
    setNoteCount(0);
    if (toolkitRef.current) {
      renderScore(newMEI);
    }
  }, [keySignature, timeSignature, renderScore]);

  // Key signatures mapping
  const keySignatures = [
    { value: '7f', label: 'C♭ major' },
    { value: '6f', label: 'G♭ major' },
    { value: '5f', label: 'D♭ major' },
    { value: '4f', label: 'A♭ major' },
    { value: '3f', label: 'E♭ major' },
    { value: '2f', label: 'B♭ major' },
    { value: '1f', label: 'F major' },
    { value: '0', label: 'C major' },
    { value: '1s', label: 'G major' },
    { value: '2s', label: 'D major' },
    { value: '3s', label: 'A major' },
    { value: '4s', label: 'E major' },
    { value: '5s', label: 'B major' },
    { value: '6s', label: 'F♯ major' },
    { value: '7s', label: 'C♯ major' },
  ];

  return (
    <div className="score-editor">
      <div className="score-controls">
        <div className="control-group">
          <h3>Score Settings</h3>
          <div className="control-row">
            <label>
              Key Signature:
              <select
                value={keySignature}
                onChange={(e) => setKeySignature(e.target.value)}
                disabled={isLoading}
              >
                {keySignatures.map(ks => (
                  <option key={ks.value} value={ks.value}>{ks.label}</option>
                ))}
              </select>
            </label>

            <label>
              Time Signature:
              <select
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value)}
                disabled={isLoading}
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
                <option value="6/8">6/8</option>
                <option value="2/4">2/4</option>
                <option value="5/4">5/4</option>
                <option value="7/8">7/8</option>
                <option value="12/8">12/8</option>
              </select>
            </label>

            <button onClick={updateScoreSettings} className="btn-secondary" disabled={isLoading}>
              Update Settings
            </button>
          </div>
        </div>

        <div className="control-group">
          <h3>Note Input {noteCount > 0 && `(${noteCount} notes)`}</h3>
          <div className="control-row">
            <label>
              Pitch:
              <select
                value={selectedPitch}
                onChange={(e) => setSelectedPitch(e.target.value)}
                disabled={isLoading}
              >
                <option value="C">C</option>
                <option value="D">D</option>
                <option value="E">E</option>
                <option value="F">F</option>
                <option value="G">G</option>
                <option value="A">A</option>
                <option value="B">B</option>
              </select>
            </label>

            <label>
              Octave:
              <select
                value={selectedOctave}
                onChange={(e) => setSelectedOctave(Number(e.target.value))}
                disabled={isLoading}
              >
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5</option>
                <option value="6">6</option>
                <option value="7">7</option>
              </select>
            </label>

            <label>
              Duration:
              <select
                value={selectedDuration}
                onChange={(e) => setSelectedDuration(e.target.value)}
                disabled={isLoading}
              >
                <option value="1">Whole</option>
                <option value="2">Half</option>
                <option value="4">Quarter</option>
                <option value="8">Eighth</option>
                <option value="16">Sixteenth</option>
                <option value="32">32nd</option>
              </select>
            </label>

            <label>
              Accidental:
              <select
                value={selectedAccidental}
                onChange={(e) => setSelectedAccidental(e.target.value)}
                disabled={isLoading}
              >
                <option value="n">Natural</option>
                <option value="s">Sharp (♯)</option>
                <option value="f">Flat (♭)</option>
              </select>
            </label>

            <button onClick={addNote} className="btn-primary" disabled={isLoading}>
              Add Note
            </button>

            <button onClick={addRest} className="btn-secondary" disabled={isLoading}>
              Add Rest
            </button>

            <button onClick={clearScore} className="btn-secondary" disabled={isLoading}>
              Clear Score
            </button>
          </div>
        </div>
      </div>

      <div className="score-display">
        {isLoading ? (
          <div className="loading">Loading Verovio from CDN...</div>
        ) : (
          <div ref={svgContainerRef} className="svg-container">
            {/* SVG will be inserted here */}
          </div>
        )}
      </div>

      <div className="mei-debug">
        <details>
          <summary>View MEI Data (Debug)</summary>
          <pre>{meiData}</pre>
        </details>
      </div>
    </div>
  );
};

export default ScoreEditorCDN;