import React, { useEffect, useRef, useState, useCallback } from 'react';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import './ScoreEditor.css';

interface Note {
  pitch: string;
  octave: number;
  duration: string;
  accidental: string;
}

interface ScoreEditorProps {
  initialMEI?: string;
}

const ScoreEditor: React.FC<ScoreEditorProps> = ({ initialMEI }) => {
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const verovioRef = useRef<VerovioToolkit | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [meiData, setMeiData] = useState<string>('');

  // Note input state
  const [selectedPitch, setSelectedPitch] = useState<string>('C');
  const [selectedOctave, setSelectedOctave] = useState<number>(4);
  const [selectedDuration, setSelectedDuration] = useState<string>('4');
  const [selectedAccidental, setSelectedAccidental] = useState<string>('n');

  // Score settings state
  const [keySignature, setKeySignature] = useState<string>('0');
  const [timeSignature, setTimeSignature] = useState<string>('4/4');

  // Default MEI template with placeholders
  const getDefaultMEI = (keySig: string, timeSig: string) => {
    const [timeNum, timeDenom] = timeSig.split('/');
    return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <meiHead>
    <fileDesc>
      <titleStmt>
        <title>Harp Glissando Studio Score</title>
      </titleStmt>
      <pubStmt>
        <availability>
          <useRestrict>Copyright (c) 2025</useRestrict>
        </availability>
      </pubStmt>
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

  // Initialize Verovio
  useEffect(() => {
    const initVerovio = async () => {
      try {
        setIsLoading(true);

        // Initialize Verovio WebAssembly module
        const verovioModule = await createVerovioModule();
        const vrvToolkit = new VerovioToolkit(verovioModule);

        // Load the default MEI or use provided initial MEI
        const defaultMEI = initialMEI || getDefaultMEI(keySignature, timeSignature);

        // Configure Verovio options
        const options = {
          scale: 40,
          pageWidth: 2000,
          pageHeight: 500,
          adjustPageHeight: true,
          footer: 'none',
          header: 'none',
          breaks: 'none',
          mmOutput: false,
        };

        vrvToolkit.setOptions(options);
        vrvToolkit.loadData(defaultMEI);

        verovioRef.current = vrvToolkit;
        setMeiData(defaultMEI);

        // Render the initial score
        renderScore(vrvToolkit, defaultMEI);

      } catch (error) {
        console.error('Error initializing Verovio:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initVerovio();
  }, []);

  // Render score to SVG
  const renderScore = useCallback((toolkit: VerovioToolkit | null, mei: string) => {
    if (!toolkit || !svgContainerRef.current) return;

    try {
      toolkit.loadData(mei);
      const svg = toolkit.renderToSVG(1);
      svgContainerRef.current.innerHTML = svg;
    } catch (error) {
      console.error('Error rendering score:', error);
    }
  }, []);

  // Add note to MEI
  const addNote = useCallback(() => {
    if (!verovioRef.current) return;

    // Convert pitch and octave to MEI format
    const pitchName = selectedPitch.toLowerCase();
    const octaveNum = selectedOctave;

    // Create note element string
    let noteElement = `<note pname="${pitchName}" oct="${octaveNum}" dur="${selectedDuration}"`;

    // Add accidental if not natural
    if (selectedAccidental !== 'n') {
      const accidMap: { [key: string]: string } = {
        's': 's',  // sharp
        'f': 'f',  // flat
        'n': 'n',  // natural
      };
      noteElement += ` accid="${accidMap[selectedAccidental]}"`;
    }

    noteElement += '/>';

    // Find the insertion point in MEI (before </layer>)
    const insertionPoint = meiData.lastIndexOf('</layer>');

    if (insertionPoint === -1) {
      console.error('Could not find insertion point in MEI');
      return;
    }

    // Insert the new note
    const updatedMEI =
      meiData.slice(0, insertionPoint) +
      '\n                  ' + noteElement +
      meiData.slice(insertionPoint);

    setMeiData(updatedMEI);
    renderScore(verovioRef.current, updatedMEI);
  }, [selectedPitch, selectedOctave, selectedDuration, selectedAccidental, meiData, renderScore]);

  // Update score settings
  const updateScoreSettings = useCallback(() => {
    if (!verovioRef.current) return;

    // Parse existing MEI to preserve notes
    const parser = new DOMParser();
    const meiDoc = parser.parseFromString(meiData, 'text/xml');
    const layerElement = meiDoc.querySelector('layer');
    const notes = layerElement ? layerElement.innerHTML : '';

    // Generate new MEI with updated settings but preserve notes
    const newMEI = getDefaultMEI(keySignature, timeSignature);

    // Insert existing notes into new MEI
    if (notes.trim()) {
      const insertionPoint = newMEI.lastIndexOf('</layer>');
      const updatedMEI =
        newMEI.slice(0, insertionPoint) +
        notes +
        newMEI.slice(insertionPoint);

      setMeiData(updatedMEI);
      renderScore(verovioRef.current, updatedMEI);
    } else {
      setMeiData(newMEI);
      renderScore(verovioRef.current, newMEI);
    }
  }, [keySignature, timeSignature, meiData, renderScore]);

  // Clear score
  const clearScore = useCallback(() => {
    const newMEI = getDefaultMEI(keySignature, timeSignature);
    setMeiData(newMEI);
    if (verovioRef.current) {
      renderScore(verovioRef.current, newMEI);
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

            <button onClick={updateScoreSettings} className="btn-secondary">
              Update Settings
            </button>
          </div>
        </div>

        <div className="control-group">
          <h3>Note Input</h3>
          <div className="control-row">
            <label>
              Pitch:
              <select
                value={selectedPitch}
                onChange={(e) => setSelectedPitch(e.target.value)}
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
              >
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5</option>
                <option value="6">6</option>
              </select>
            </label>

            <label>
              Duration:
              <select
                value={selectedDuration}
                onChange={(e) => setSelectedDuration(e.target.value)}
              >
                <option value="1">Whole</option>
                <option value="2">Half</option>
                <option value="4">Quarter</option>
                <option value="8">Eighth</option>
                <option value="16">Sixteenth</option>
              </select>
            </label>

            <label>
              Accidental:
              <select
                value={selectedAccidental}
                onChange={(e) => setSelectedAccidental(e.target.value)}
              >
                <option value="n">Natural</option>
                <option value="s">Sharp (♯)</option>
                <option value="f">Flat (♭)</option>
              </select>
            </label>

            <button onClick={addNote} className="btn-primary">
              Add Note
            </button>

            <button onClick={clearScore} className="btn-secondary">
              Clear Score
            </button>
          </div>
        </div>
      </div>

      <div className="score-display">
        {isLoading && <div className="loading">Loading Verovio...</div>}
        <div
          ref={svgContainerRef}
          className="svg-container"
          style={{ display: isLoading ? 'none' : 'block' }}
        />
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

export default ScoreEditor;