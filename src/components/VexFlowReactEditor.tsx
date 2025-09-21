import React, { useState, useRef, useEffect } from 'react';
import Vex from 'vexflow';

interface NoteData {
  pitch: string;
  octave: string;
  duration: string;
  accidental: string;
  key: string;
  id: number;
  x: number;  // Store the x position where the note was placed
}

// Use Vex.Flow directly from the import
const VF = Vex.Flow;

const VexFlowReactEditor: React.FC = () => {
  const [notes, setNotes] = useState<NoteData[]>([]);
  const [pitch, setPitch] = useState('c');
  const [octave, setOctave] = useState('4');
  const [duration, setDuration] = useState('q');
  const [accidental, setAccidental] = useState('');
  const [status, setStatus] = useState('Ready to add notes!');
  const [hoveredNote, setHoveredNote] = useState<{pitch: string, octave: string} | null>(null);
  const [clickMode, setClickMode] = useState(true);
  const [staveInfo, setStaveInfo] = useState<{x: number, y: number, width: number, height: number} | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    initializeScore();
  }, []);

  useEffect(() => {
    renderScore();
  }, [notes]);

  // Debug: Log when component mounts
  useEffect(() => {
    console.log('VexFlowReactEditor mounted, VF available:', !!VF);
  }, []);

  const initializeScore = () => {
    if (!outputRef.current) return;

    // Clear the output
    outputRef.current.innerHTML = '';

    try {
      // Create an SVG renderer (VexFlow 4 API)
      const renderer = new VF.Renderer(outputRef.current, VF.Renderer.Backends.SVG);
      renderer.resize(900, 200);
      const context = renderer.getContext();
      context.setFont("Arial", 10);

      // Create a stave
      const stave = new VF.Stave(10, 40, 400);
      stave.addClef("treble").addTimeSignature("4/4");
      stave.setContext(context).draw();

      // Store stave position info
      setStaveInfo({
        x: 10,
        y: 40,
        width: 400,
        height: 80
      });

      setStatus('Score initialized. Add notes to begin!');
    } catch (error: any) {
      setStatus('Error initializing score: ' + error.message);
      console.error(error);
    }
  };

  const addNote = (notePitch?: string, noteOctave?: string, xPosition?: number) => {
    const p = notePitch || pitch;
    const o = noteOctave || octave;

    // If no x position provided, place at the end
    const x = xPosition !== undefined ? xPosition : 150 + (notes.length * 80);

    const newNote: NoteData = {
      id: Date.now(),
      pitch: p,
      octave: o,
      duration,
      accidental,
      key: `${p}${accidental ? accidental : ''}/${o}`,
      x: x
    };

    // Sort notes by x position to keep them in order
    const updatedNotes = [...notes, newNote].sort((a, b) => a.x - b.x);
    setNotes(updatedNotes);
  };

  const removeNote = (id: number) => {
    setNotes(notes.filter(n => n.id !== id));
  };

  const handleStaffClick = (e: React.MouseEvent) => {
    console.log('Click detected!', clickMode, staveInfo);
    if (!clickMode || !staveInfo) return;

    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    console.log('Click position:', x, y, 'Rect:', rect);

    // The output div is 100% width, so we need to scale
    const scaledY = (y / rect.height) * 200; // 200 is SVG height

    console.log('Scaled Y:', scaledY, 'Stave info:', staveInfo);

    // Check if click is within staff bounds
    if (scaledY < staveInfo.y - 10 || scaledY > staveInfo.y + staveInfo.height + 10) {
      console.log('Click outside staff bounds', scaledY, staveInfo);
      return;
    }

    // VexFlow staff lines positions (from top to bottom)
    // Line 1 (top): y=40, Note: F5
    // Space: E5
    // Line 2: y=50, Note: D5
    // Space: C5
    // Line 3: y=60, Note: B4
    // Space: A4
    // Line 4: y=70, Note: G4
    // Space: F4
    // Line 5: y=80, Note: E4
    // Below: D4, C4, etc.

    const lineSpacing = 10;
    const topLineY = staveInfo.y;

    // Calculate position relative to top staff line
    const relativeY = scaledY - topLineY;
    const linePosition = Math.round(relativeY / (lineSpacing / 2));

    // Map line position to pitch (0 = top line = F5)
    const pitchMap: [number, string, string][] = [
      [-2, 'a', '5'],
      [-1, 'g', '5'],
      [0, 'f', '5'],
      [1, 'e', '5'],
      [2, 'd', '5'],
      [3, 'c', '5'],
      [4, 'b', '4'],
      [5, 'a', '4'],
      [6, 'g', '4'],
      [7, 'f', '4'],
      [8, 'e', '4'],
      [9, 'd', '4'],
      [10, 'c', '4'],
      [11, 'b', '3'],
      [12, 'a', '3']
    ];

    // Find closest pitch
    let closestPitch = 'c';
    let closestOctave = '4';
    let minDiff = 999;

    pitchMap.forEach(([pos, p, o]) => {
      const diff = Math.abs(linePosition - pos);
      if (diff < minDiff) {
        minDiff = diff;
        closestPitch = p;
        closestOctave = o;
      }
    });

    // Calculate x position from click (reuse existing rect from above)
    const clickX = e.clientX - rect.left;
    const scaledX = (clickX / rect.width) * 900; // Scale to SVG width

    console.log('Adding note:', closestPitch, closestOctave, 'at x position', scaledX);
    addNote(closestPitch, closestOctave, scaledX);
    setHoveredNote(null); // Clear hover after clicking
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!clickMode || !staveInfo) return;

    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const y = e.clientY - rect.top;

    // Account for padding of the parent div (20px)
    const scaledY = (y / rect.height) * 200;

    if (scaledY < staveInfo.y - 10 || scaledY > staveInfo.y + staveInfo.height + 10) {
      setHoveredNote(null);
      return;
    }

    const lineSpacing = 10;
    const topLineY = staveInfo.y;
    const relativeY = scaledY - topLineY;
    const linePosition = Math.round(relativeY / (lineSpacing / 2));

    const pitchMap: [number, string, string][] = [
      [-2, 'a', '5'],
      [-1, 'g', '5'],
      [0, 'f', '5'],
      [1, 'e', '5'],
      [2, 'd', '5'],
      [3, 'c', '5'],
      [4, 'b', '4'],
      [5, 'a', '4'],
      [6, 'g', '4'],
      [7, 'f', '4'],
      [8, 'e', '4'],
      [9, 'd', '4'],
      [10, 'c', '4'],
      [11, 'b', '3'],
      [12, 'a', '3']
    ];

    let closestPitch = 'c';
    let closestOctave = '4';
    let minDiff = 999;

    pitchMap.forEach(([pos, p, o]) => {
      const diff = Math.abs(linePosition - pos);
      if (diff < minDiff) {
        minDiff = diff;
        closestPitch = p;
        closestOctave = o;
      }
    });

    setHoveredNote({ pitch: closestPitch, octave: closestOctave });
  };

  const clearNotes = () => {
    setNotes([]);
    initializeScore();
  };

  const renderScore = () => {
    if (!outputRef.current) return;

    if (notes.length === 0) {
      initializeScore();
      return;
    }

    outputRef.current.innerHTML = '';

    try {
      // Create renderer (VexFlow 4 API)
      const renderer = new VF.Renderer(outputRef.current, VF.Renderer.Backends.SVG);
      renderer.resize(900, 200);
      const context = renderer.getContext();
      context.setFont("Arial", 10);

      // Create stave
      const stave = new VF.Stave(10, 40, 850);
      stave.addClef("treble").addTimeSignature("4/4");
      stave.setContext(context).draw();

      // Store stave position info
      setStaveInfo({
        x: 10,
        y: 40,
        width: 850,
        height: 80
      });

      // Render each note individually at its fixed position
      notes.forEach((note, index) => {
        try {
          // Create a mini stave for this note (invisible)
          const noteStave = new VF.Stave(note.x - 30, 40, 80);
          noteStave.setContext(context);

          // Create the note
          const staveNote = new VF.StaveNote({
            clef: "treble",
            keys: [note.key],
            duration: note.duration
          });

          // Add accidentals if present
          if (note.accidental) {
            staveNote.addModifier(new VF.Accidental(note.accidental), 0);
          }

          // Create a voice for just this note
          const voice = new VF.Voice({
            num_beats: 1,
            beat_value: 4
          });
          voice.setMode(VF.Voice.Mode.SOFT);
          voice.addTickables([staveNote]);

          // Format and draw
          const formatter = new VF.Formatter().joinVoices([voice]);
          formatter.format([voice], 60);
          voice.draw(context, noteStave);
        } catch (err) {
          console.error('Error rendering note:', note, err);
        }
      });

      setStatus(`Score rendered with ${notes.length} note(s)`);
    } catch (error: any) {
      setStatus('Error rendering score: ' + error.message);
      console.error(error);
    }
  };

  const getDurationName = (dur: string): string => {
    const names: { [key: string]: string } = {
      'w': 'whole',
      'h': 'half',
      'q': 'quarter',
      '8': 'eighth',
      '16': 'sixteenth'
    };
    return names[dur] || dur;
  };

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      padding: '20px',
      background: '#f5f5f5',
      minHeight: '100vh',
      zIndex: 1000,
      overflow: 'auto'
    }}>
      <div style={{
        maxWidth: '1200px',
        margin: '0 auto',
        background: 'white',
        padding: '30px',
        borderRadius: '10px',
        boxShadow: '0 2px 10px rgba(0,0,0,0.1)'
      }}>
        <h1 style={{ color: '#333', marginBottom: '20px', fontSize: '24px' }}>
          🎵 VexFlow Score Editor (React)
        </h1>

        <div style={{
          padding: '10px',
          background: status.includes('Error') ? '#f8d7da' : '#d4edda',
          border: `1px solid ${status.includes('Error') ? '#f5c6cb' : '#c3e6cb'}`,
          borderRadius: '5px',
          color: status.includes('Error') ? '#721c24' : '#155724',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <span>{status}</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              checked={clickMode}
              onChange={(e) => setClickMode(e.target.checked)}
            />
            <span>Click to place notes</span>
          </label>
        </div>

        <div style={{
          padding: '5px 10px',
          background: hoveredNote && clickMode ? '#fff3cd' : '#f0f0f0',
          border: `1px solid ${hoveredNote && clickMode ? '#ffeaa7' : '#ddd'}`,
          borderRadius: '3px',
          marginBottom: '10px',
          fontSize: '12px',
          minHeight: '20px'
        }}>
          {hoveredNote && clickMode ? (
            <>Hovering: {hoveredNote.pitch.toUpperCase()}{hoveredNote.octave}</>
          ) : (
            clickMode ? 'Move mouse over staff to preview note placement' : 'Enable "Click to place notes" to add notes by clicking'
          )}
        </div>

        <div style={{
          background: '#f9f9f9',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '30px',
          display: 'flex',
          gap: '20px',
          flexWrap: 'wrap',
          alignItems: 'flex-end'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>
              Pitch:
            </label>
            <select
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              style={{
                padding: '8px 15px',
                border: '1px solid #ddd',
                borderRadius: '5px',
                fontSize: '14px',
                background: 'white'
              }}
            >
              <option value="c">C</option>
              <option value="d">D</option>
              <option value="e">E</option>
              <option value="f">F</option>
              <option value="g">G</option>
              <option value="a">A</option>
              <option value="b">B</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>
              Octave:
            </label>
            <select
              value={octave}
              onChange={(e) => setOctave(e.target.value)}
              style={{
                padding: '8px 15px',
                border: '1px solid #ddd',
                borderRadius: '5px',
                fontSize: '14px',
                background: 'white'
              }}
            >
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5">5</option>
              <option value="6">6</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>
              Duration:
            </label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              style={{
                padding: '8px 15px',
                border: '1px solid #ddd',
                borderRadius: '5px',
                fontSize: '14px',
                background: 'white'
              }}
            >
              <option value="w">Whole</option>
              <option value="h">Half</option>
              <option value="q">Quarter</option>
              <option value="8">Eighth</option>
              <option value="16">Sixteenth</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>
              Accidental:
            </label>
            <select
              value={accidental}
              onChange={(e) => setAccidental(e.target.value)}
              style={{
                padding: '8px 15px',
                border: '1px solid #ddd',
                borderRadius: '5px',
                fontSize: '14px',
                background: 'white'
              }}
            >
              <option value="">None</option>
              <option value="#">Sharp</option>
              <option value="b">Flat</option>
              <option value="n">Natural</option>
            </select>
          </div>

          <button
            onClick={() => addNote(undefined, undefined, undefined)}
            style={{
              padding: '8px 15px',
              background: '#4CAF50',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            Add Note
          </button>

          <button
            onClick={clearNotes}
            style={{
              padding: '8px 15px',
              background: '#f44336',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            Clear All
          </button>
        </div>

        <div style={{
          background: 'white',
          border: '2px solid #ddd',
          borderRadius: '8px',
          padding: '20px',
          marginBottom: '20px',
          position: 'relative'
        }}>
          <div
            ref={outputRef}
            style={{ width: '100%', minHeight: '200px' }}
          />
          {/* Invisible overlay for click detection */}
          <div
            style={{
              position: 'absolute',
              top: '20px',
              left: '20px',
              right: '20px',
              bottom: '20px',
              cursor: clickMode ? 'crosshair' : 'default',
              zIndex: 10,
              // Light overlay to show clickable area
              backgroundColor: clickMode ? 'rgba(100, 100, 255, 0.02)' : 'transparent',
              border: clickMode ? '1px dashed rgba(100, 100, 255, 0.2)' : 'none'
            }}
            onClick={handleStaffClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredNote(null)}
          />
        </div>

        <div style={{
          marginTop: '20px',
          padding: '15px',
          background: '#f0f0f0',
          borderRadius: '8px'
        }}>
          <h3 style={{ color: '#333', marginBottom: '10px' }}>Notes in Score:</h3>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {notes.length === 0 ? (
              <span style={{ color: '#999' }}>No notes added yet</span>
            ) : (
              notes.map((n, i) => (
                <span
                  key={i}
                  style={{
                    padding: '5px 10px',
                    background: 'white',
                    border: '1px solid #ddd',
                    borderRadius: '5px',
                    fontSize: '14px'
                  }}
                >
                  <span style={{ cursor: 'pointer' }} onClick={() => removeNote(n.id)}>
                    {n.pitch.toUpperCase()}
                    {n.accidental === '#' ? '♯' : n.accidental === 'b' ? '♭' : ''}
                    {n.octave} ({getDurationName(n.duration)})
                  </span>
                </span>
              ))
            )}
          </div>
        </div>

        <div style={{
          marginTop: '20px',
          padding: '15px',
          background: '#e3f2fd',
          borderRadius: '8px',
          color: '#1976d2'
        }}>
          <strong>Instructions:</strong> Click on the staff to place notes, or use the controls above.
          Click on existing notes to remove them. Toggle "Click to place notes" to enable/disable click mode.
          VexFlow renders professional music notation automatically.
        </div>
      </div>
    </div>
  );
};

export default VexFlowReactEditor;