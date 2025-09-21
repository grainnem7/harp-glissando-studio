import React, { useState, useRef } from 'react';

interface Note {
  id: number;
  pitch: string;
  octave: string;
  duration: string;
  accidental: string;
  x: number;
  y: number;
}

const WorkingScoreEditor: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [pitch, setPitch] = useState('C');
  const [octave, setOctave] = useState('4');
  const [duration, setDuration] = useState('quarter');
  const [accidental, setAccidental] = useState('');
  const [nextX, setNextX] = useState(200);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const pitchMap: { [key: string]: number } = {
    'C6': 70,
    'B5': 80,
    'A5': 90,
    'G5': 100,
    'F5': 110,
    'E5': 120,
    'D5': 130,
    'C5': 140,
    'B4': 150,
    'A4': 160,
    'G4': 170,
    'F4': 180,
    'E4': 190,
    'D4': 200,
    'C4': 210,
    'B3': 220,
    'A3': 230
  };

  const addNote = () => {
    const noteKey = pitch + octave;
    const y = pitchMap[noteKey] || 140;

    const newNote: Note = {
      id: Date.now(),
      pitch,
      octave,
      duration,
      accidental,
      x: nextX,
      y
    };

    setNotes([...notes, newNote]);
    setNextX(nextX + 60);
  };

  const clearAll = () => {
    setNotes([]);
    setNextX(200);
  };

  const removeNote = (id: number) => {
    const newNotes = notes.filter(n => n.id !== id);
    setNotes(newNotes);
    if (newNotes.length === 0) {
      setNextX(200);
    }
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Scale to viewBox coordinates
    const svgX = (x / rect.width) * 1000;
    const svgY = (y / rect.height) * 300;

    if (svgX >= 180 && svgX <= 900 && svgY >= 70 && svgY <= 230) {
      // Find closest pitch
      const snappedY = Math.round(svgY / 10) * 10;
      let closestPitch = 'C';
      let closestOctave = '4';
      let minDiff = 999;

      Object.entries(pitchMap).forEach(([key, yPos]) => {
        const diff = Math.abs(yPos - snappedY);
        if (diff < minDiff) {
          minDiff = diff;
          closestPitch = key[0];
          closestOctave = key[key.length - 1];
        }
      });

      // Add the note
      const newNote: Note = {
        id: Date.now(),
        pitch: closestPitch,
        octave: closestOctave,
        duration,
        accidental,
        x: nextX,
        y: snappedY
      };

      setNotes([...notes, newNote]);
      setNextX(nextX + 60);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const svgX = (x / rect.width) * 1000;
    const svgY = (y / rect.height) * 300;

    if (svgX >= 180 && svgX <= 900 && svgY >= 70 && svgY <= 230) {
      const snappedY = Math.round(svgY / 10) * 10;
      setHoverPos({ x: nextX, y: snappedY });
    } else {
      setHoverPos(null);
    }
  };

  // Log to check if component is mounting
  console.log('WorkingScoreEditor is rendering');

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
      <div style={{ maxWidth: '1200px', margin: '0 auto', background: 'white', padding: '30px', borderRadius: '10px', boxShadow: '0 2px 10px rgba(0,0,0,0.1)' }}>
        <h1 style={{ color: '#333', marginBottom: '20px', fontSize: '24px' }}>🎼 Interactive Score Editor</h1>

        <div style={{ background: '#f9f9f9', padding: '20px', borderRadius: '8px', marginBottom: '30px', display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>Pitch:</label>
            <select
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              style={{ padding: '8px 15px', border: '1px solid #ddd', borderRadius: '5px', fontSize: '14px', background: 'white' }}
            >
              <option value="C">C</option>
              <option value="D">D</option>
              <option value="E">E</option>
              <option value="F">F</option>
              <option value="G">G</option>
              <option value="A">A</option>
              <option value="B">B</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>Octave:</label>
            <select
              value={octave}
              onChange={(e) => setOctave(e.target.value)}
              style={{ padding: '8px 15px', border: '1px solid #ddd', borderRadius: '5px', fontSize: '14px', background: 'white' }}
            >
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5">5</option>
              <option value="6">6</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>Duration:</label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              style={{ padding: '8px 15px', border: '1px solid #ddd', borderRadius: '5px', fontSize: '14px', background: 'white' }}
            >
              <option value="whole">Whole</option>
              <option value="half">Half</option>
              <option value="quarter">Quarter</option>
              <option value="eighth">Eighth</option>
              <option value="sixteenth">Sixteenth</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>Accidental:</label>
            <select
              value={accidental}
              onChange={(e) => setAccidental(e.target.value)}
              style={{ padding: '8px 15px', border: '1px solid #ddd', borderRadius: '5px', fontSize: '14px', background: 'white' }}
            >
              <option value="">None</option>
              <option value="sharp">Sharp ♯</option>
              <option value="flat">Flat ♭</option>
            </select>
          </div>

          <button
            onClick={addNote}
            style={{ padding: '8px 15px', background: '#4CAF50', color: 'white', border: 'none', borderRadius: '5px', fontSize: '14px', cursor: 'pointer' }}
          >
            Add Note
          </button>

          <button
            onClick={clearAll}
            style={{ padding: '8px 15px', background: '#f44336', color: 'white', border: 'none', borderRadius: '5px', fontSize: '14px', cursor: 'pointer' }}
          >
            Clear All
          </button>
        </div>

        <div style={{ background: 'white', border: '2px solid #ddd', borderRadius: '8px', padding: '20px', cursor: 'crosshair' }}>
          <svg
            ref={svgRef}
            width="100%"
            height="300"
            viewBox="0 0 1000 300"
            onClick={handleSvgClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverPos(null)}
          >
            {/* Staff lines */}
            <g>
              {[0, 1, 2, 3, 4].map(i => (
                <line
                  key={i}
                  x1="50"
                  y1={100 + i * 20}
                  x2="950"
                  y2={100 + i * 20}
                  stroke="black"
                  strokeWidth="1"
                />
              ))}
            </g>

            {/* Bar lines */}
            <line x1="50" y1="100" x2="50" y2="180" stroke="black" strokeWidth="2" />
            <line x1="950" y1="100" x2="950" y2="180" stroke="black" strokeWidth="2" />

            {/* Clef */}
            <text x="70" y="155" fontSize="50" fill="black">𝄞</text>

            {/* Time signature */}
            <text x="130" y="125" fontSize="20" fill="black" textAnchor="middle">4</text>
            <text x="130" y="165" fontSize="20" fill="black" textAnchor="middle">4</text>

            {/* Hover preview */}
            {hoverPos && (
              <ellipse
                cx={hoverPos.x}
                cy={hoverPos.y}
                rx="7"
                ry="5"
                fill="#888"
                opacity="0.4"
                transform={`rotate(-20 ${hoverPos.x} ${hoverPos.y})`}
              />
            )}

            {/* Notes */}
            {notes.map(note => (
              <g key={note.id} onClick={(e) => { e.stopPropagation(); removeNote(note.id); }} style={{ cursor: 'pointer' }}>
                {/* Leger lines if needed */}
                {note.y >= 210 && (
                  <line x1={note.x - 15} y1="210" x2={note.x + 15} y2="210" stroke="black" strokeWidth="1" />
                )}

                {/* Accidental */}
                {note.accidental && (
                  <text x={note.x - 20} y={note.y + 5} fontSize="16">
                    {note.accidental === 'sharp' ? '♯' : '♭'}
                  </text>
                )}

                {/* Note head */}
                <ellipse
                  cx={note.x}
                  cy={note.y}
                  rx="7"
                  ry="5"
                  fill={(note.duration === 'whole' || note.duration === 'half') ? 'none' : 'black'}
                  stroke="black"
                  strokeWidth={(note.duration === 'whole' || note.duration === 'half') ? '2' : '1'}
                  transform={`rotate(-20 ${note.x} ${note.y})`}
                />

                {/* Stem */}
                {note.duration !== 'whole' && (
                  <line
                    x1={note.x + (note.y > 140 ? 7 : -7)}
                    y1={note.y}
                    x2={note.x + (note.y > 140 ? 7 : -7)}
                    y2={note.y + (note.y > 140 ? -35 : 35)}
                    stroke="black"
                    strokeWidth="1.5"
                  />
                )}

                {/* Flags for eighth and sixteenth notes */}
                {(note.duration === 'eighth' || note.duration === 'sixteenth') && (
                  <path
                    d={`M ${note.x + (note.y > 140 ? 7 : -7)} ${note.y + (note.y > 140 ? -35 : 35)} q 0 ${note.y > 140 ? 15 : -15} 12 ${note.y > 140 ? 10 : -10}`}
                    fill="none"
                    stroke="black"
                    strokeWidth="2"
                  />
                )}
              </g>
            ))}
          </svg>
        </div>

        <div style={{ marginTop: '20px', padding: '15px', background: '#f0f0f0', borderRadius: '8px' }}>
          <h3 style={{ color: '#333', marginBottom: '10px' }}>Notes:</h3>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {notes.length === 0 ? (
              <span style={{ color: '#999' }}>No notes added yet</span>
            ) : (
              notes.map(n => (
                <span
                  key={n.id}
                  style={{ padding: '5px 10px', background: 'white', border: '1px solid #ddd', borderRadius: '5px', fontSize: '14px' }}
                >
                  {n.pitch}{n.accidental === 'sharp' ? '♯' : n.accidental === 'flat' ? '♭' : ''}{n.octave}
                </span>
              ))
            )}
          </div>
        </div>

        <div style={{ marginTop: '20px', padding: '15px', background: '#e3f2fd', borderRadius: '8px', color: '#1976d2' }}>
          <strong>Instructions:</strong> Click on the staff to place notes at that position, or use the controls above to add notes. Click on existing notes to remove them.
        </div>
      </div>
    </div>
  );
};

export default WorkingScoreEditor;