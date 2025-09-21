import React, { useState, useRef, useEffect } from 'react';
import Vex from 'vexflow';

interface Note {
  id: number;
  keys: string[];  // Array for chords
  duration: string;
  accidental: string;
  x: number;  // Fixed x position
}

const VF = Vex.Flow;

const HybridScoreEditor: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [duration, setDuration] = useState('q');
  const [accidental, setAccidental] = useState('');
  const [hoveredPosition, setHoveredPosition] = useState<{ x: number; y: number; pitch: string } | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  // Define staff bounds
  const STAFF_LEFT = 100;
  const STAFF_RIGHT = 850;
  const STAFF_TOP = 40;
  const STAFF_HEIGHT = 80;

  useEffect(() => {
    renderScore();
  }, [notes]);

  const renderScore = () => {
    if (!outputRef.current) return;

    outputRef.current.innerHTML = '';

    try {
      // Create renderer
      const renderer = new VF.Renderer(outputRef.current, VF.Renderer.Backends.SVG);
      renderer.resize(900, 200);
      const context = renderer.getContext();
      context.setFont("Arial", 10);

      // Draw main staff
      const stave = new VF.Stave(10, STAFF_TOP, 880);
      stave.addClef("treble").addTimeSignature("4/4");
      stave.setContext(context).draw();

      // Group notes by x position for chord building
      const noteGroups = new Map<number, Note[]>();
      notes.forEach(note => {
        const xKey = Math.round(note.x / 10) * 10; // Round to nearest 10 pixels
        if (!noteGroups.has(xKey)) {
          noteGroups.set(xKey, []);
        }
        noteGroups.get(xKey)!.push(note);
      });

      // Render each note group
      noteGroups.forEach((groupNotes, xPos) => {
        if (xPos < STAFF_LEFT || xPos > STAFF_RIGHT) return;

        // Combine notes at same position into a chord
        const keys = groupNotes.flatMap(n => n.keys);
        const duration = groupNotes[0].duration;
        const accidentals = groupNotes.map(n => n.accidental || null);

        try {
          // Create mini stave for this note/chord
          const noteStave = new VF.Stave(xPos - 30, STAFF_TOP, 80);
          noteStave.setContext(context);

          // Create the note or chord
          const staveNote = new VF.StaveNote({
            clef: "treble",
            keys: keys,
            duration: duration
          });

          // Add accidentals
          accidentals.forEach((acc, i) => {
            if (acc) {
              staveNote.addModifier(new VF.Accidental(acc), i);
            }
          });

          // Create voice and render
          const voice = new VF.Voice({
            num_beats: 1,
            beat_value: 4
          });
          voice.setMode(VF.Voice.Mode.SOFT);
          voice.addTickables([staveNote]);

          const formatter = new VF.Formatter().joinVoices([voice]);
          formatter.format([voice], 60);
          voice.draw(context, noteStave);
        } catch (err) {
          console.error('Error rendering note group:', err);
        }
      });

    } catch (error: any) {
      console.error('Error rendering score:', error);
    }
  };

  const getPitchFromY = (y: number): string => {
    // Map Y position to pitch (same as our original)
    const staffLineY = STAFF_TOP;
    const lineSpacing = 10;
    const relativeY = y - staffLineY;
    const linePosition = Math.round(relativeY / (lineSpacing / 2));

    const pitchMap: { [key: number]: string } = {
      [-2]: 'a/5',
      [-1]: 'g/5',
      [0]: 'f/5',
      [1]: 'e/5',
      [2]: 'd/5',
      [3]: 'c/5',
      [4]: 'b/4',
      [5]: 'a/4',
      [6]: 'g/4',
      [7]: 'f/4',
      [8]: 'e/4',
      [9]: 'd/4',
      [10]: 'c/4',
      [11]: 'b/3',
      [12]: 'a/3'
    };

    return pitchMap[linePosition] || 'c/4';
  };

  const handleClick = (e: React.MouseEvent) => {
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Scale to SVG coordinates
    const scaledX = (x / rect.width) * 900;
    const scaledY = (y / rect.height) * 200;

    // Check if within staff bounds
    if (scaledX < STAFF_LEFT || scaledX > STAFF_RIGHT) return;
    if (scaledY < STAFF_TOP - 10 || scaledY > STAFF_TOP + STAFF_HEIGHT + 10) return;

    // Check if clicking on existing note to remove it
    const clickedNote = notes.find(n => {
      const xDiff = Math.abs(n.x - scaledX);
      // Check if any key in the note matches the clicked position
      const clickedPitch = getPitchFromY(scaledY);
      return xDiff < 20 && n.keys.includes(clickedPitch);
    });

    if (clickedNote) {
      // Remove the specific pitch from the chord, or the whole note if it's the only pitch
      if (clickedNote.keys.length > 1) {
        const clickedPitch = getPitchFromY(scaledY);
        const updatedKeys = clickedNote.keys.filter(k => k !== clickedPitch);
        setNotes(notes.map(n =>
          n.id === clickedNote.id ? { ...n, keys: updatedKeys } : n
        ));
      } else {
        setNotes(notes.filter(n => n.id !== clickedNote.id));
      }
      return;
    }

    // Add note or add to chord
    const pitch = getPitchFromY(scaledY);

    // Check if there's already a note at this x position (chord building)
    const existingNote = notes.find(n => Math.abs(n.x - scaledX) < 20);

    if (existingNote) {
      // Add to existing chord if pitch not already there
      if (!existingNote.keys.includes(pitch)) {
        setNotes(notes.map(n =>
          n.id === existingNote.id
            ? { ...n, keys: [...n.keys, pitch].sort() }
            : n
        ));
      }
    } else {
      // Create new note
      const newNote: Note = {
        id: Date.now(),
        keys: [pitch],
        duration,
        accidental,
        x: scaledX
      };
      setNotes([...notes, newNote].sort((a, b) => a.x - b.x));
    }

    setHoveredPosition(null);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const scaledX = (x / rect.width) * 900;
    const scaledY = (y / rect.height) * 200;

    if (scaledX < STAFF_LEFT || scaledX > STAFF_RIGHT ||
        scaledY < STAFF_TOP - 10 || scaledY > STAFF_TOP + STAFF_HEIGHT + 10) {
      setHoveredPosition(null);
      return;
    }

    const pitch = getPitchFromY(scaledY);
    setHoveredPosition({ x: scaledX, y: scaledY, pitch });
  };

  const clearAll = () => {
    setNotes([]);
    setHoveredPosition(null);
  };

  return (
    <div style={{
      padding: '20px',
      background: '#f5f5f5',
      minHeight: '100vh'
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
          🎵 Hybrid Score Editor (Original Logic + VexFlow Rendering)
        </h1>

        <div style={{
          padding: '10px',
          background: '#d4edda',
          border: '1px solid #c3e6cb',
          borderRadius: '5px',
          color: '#155724',
          marginBottom: '20px'
        }}>
          Click to place notes • Click same vertical position to build chords • Click existing notes to remove
        </div>

        {hoveredPosition && (
          <div style={{
            padding: '5px 10px',
            background: '#fff3cd',
            border: '1px solid #ffeaa7',
            borderRadius: '3px',
            marginBottom: '10px',
            fontSize: '12px'
          }}>
            Hovering: {hoveredPosition.pitch.replace('/', '').toUpperCase()}
          </div>
        )}

        <div style={{
          background: '#f9f9f9',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '30px',
          display: 'flex',
          gap: '20px',
          alignItems: 'center'
        }}>
          <div>
            <label style={{ fontSize: '14px', color: '#666', marginRight: '10px' }}>Duration:</label>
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

          <div>
            <label style={{ fontSize: '14px', color: '#666', marginRight: '10px' }}>Accidental:</label>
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
            onClick={clearAll}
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
          position: 'relative'
        }}>
          <div ref={outputRef} style={{ width: '100%', minHeight: '200px' }} />

          {/* Click overlay */}
          <div
            style={{
              position: 'absolute',
              top: '20px',
              left: '20px',
              right: '20px',
              bottom: '20px',
              cursor: 'crosshair',
              zIndex: 10
            }}
            onClick={handleClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredPosition(null)}
          />

          {/* Hover preview */}
          {hoveredPosition && (
            <div
              style={{
                position: 'absolute',
                left: `${(hoveredPosition.x / 900) * 100}%`,
                top: `${(hoveredPosition.y / 200) * 100}%`,
                width: '14px',
                height: '10px',
                background: 'rgba(0, 100, 200, 0.3)',
                borderRadius: '50%',
                transform: 'translate(-50%, -50%) rotate(-20deg)',
                pointerEvents: 'none',
                zIndex: 9
              }}
            />
          )}
        </div>

        <div style={{
          marginTop: '20px',
          padding: '15px',
          background: '#f0f0f0',
          borderRadius: '8px'
        }}>
          <h3 style={{ color: '#333', marginBottom: '10px' }}>Notes: {notes.length}</h3>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {notes.length === 0 ? (
              <span style={{ color: '#999' }}>No notes added yet</span>
            ) : (
              notes.map(n => (
                <span
                  key={n.id}
                  style={{
                    padding: '5px 10px',
                    background: 'white',
                    border: '1px solid #ddd',
                    borderRadius: '5px',
                    fontSize: '14px',
                    cursor: 'pointer'
                  }}
                  onClick={() => setNotes(notes.filter(note => note.id !== n.id))}
                >
                  {n.keys.map(k => k.replace('/', '').toUpperCase()).join('+')}
                  {n.accidental && ` ${n.accidental}`}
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
          <strong>Instructions:</strong> This editor works exactly like our original version - click to place notes at exact positions,
          build chords by clicking the same vertical line, remove notes by clicking them. The difference is it uses VexFlow
          for professional music notation rendering.
        </div>
      </div>
    </div>
  );
};

export default HybridScoreEditor;