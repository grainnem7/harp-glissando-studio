import React, { useState, useCallback } from 'react';

interface Note {
  pitch: string;
  octave: number;
  duration: string;
  accidental: string;
  x: number;
}

const ScoreEditorBasic: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedPitch, setSelectedPitch] = useState<string>('C');
  const [selectedOctave, setSelectedOctave] = useState<number>(4);
  const [selectedDuration, setSelectedDuration] = useState<string>('4');
  const [selectedAccidental, setSelectedAccidental] = useState<string>('n');

  // Calculate Y position based on pitch and octave
  const getNoteY = (pitch: string, octave: number): number => {
    const pitchMap: { [key: string]: number } = {
      'C': 0, 'D': 1, 'E': 2, 'F': 3, 'G': 4, 'A': 5, 'B': 6
    };
    const baseY = 180; // Middle of staff
    const octaveOffset = (4 - octave) * 35; // 7 notes * 5 pixels spacing
    const pitchOffset = pitchMap[pitch] * 5;
    return baseY + octaveOffset - pitchOffset;
  };

  // Add a note
  const addNote = useCallback(() => {
    const newNote: Note = {
      pitch: selectedPitch,
      octave: selectedOctave,
      duration: selectedDuration,
      accidental: selectedAccidental,
      x: 150 + notes.length * 60 // Space notes horizontally
    };
    setNotes([...notes, newNote]);
  }, [notes, selectedPitch, selectedOctave, selectedDuration, selectedAccidental]);

  // Clear all notes
  const clearScore = useCallback(() => {
    setNotes([]);
  }, []);

  // Get note head based on duration
  const getNoteHead = (duration: string) => {
    return duration === '1' || duration === '2' ? 'open' : 'filled';
  };

  return (
    <div style={{ width: '100%', background: 'white', color: 'black', padding: '20px' }}>
      <div style={{ background: '#f8f9fa', padding: '20px', borderRadius: '8px', marginBottom: '20px' }}>
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#333', marginBottom: '15px' }}>Note Input ({notes.length} notes)</h3>
          <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', color: '#555' }}>
              Pitch:
              <select style={{ padding: '8px', border: '1px solid #ccc', borderRadius: '4px', background: 'white' }}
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

            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', color: '#555' }}>
              Octave:
              <select style={{ padding: '8px', border: '1px solid #ccc', borderRadius: '4px', background: 'white' }}
                value={selectedOctave}
                onChange={(e) => setSelectedOctave(Number(e.target.value))}
              >
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5</option>
                <option value="6">6</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', color: '#555' }}>
              Duration:
              <select style={{ padding: '8px', border: '1px solid #ccc', borderRadius: '4px', background: 'white' }}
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

            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', color: '#555' }}>
              Accidental:
              <select style={{ padding: '8px', border: '1px solid #ccc', borderRadius: '4px', background: 'white' }}
                value={selectedAccidental}
                onChange={(e) => setSelectedAccidental(e.target.value)}
              >
                <option value="n">Natural</option>
                <option value="s">Sharp (♯)</option>
                <option value="f">Flat (♭)</option>
              </select>
            </label>

            <button onClick={addNote} style={{ padding: '8px 20px', background: '#4A90E2', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Add Note
            </button>

            <button onClick={clearScore} style={{ padding: '8px 20px', background: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Clear Score
            </button>
          </div>
        </div>
      </div>

      <div style={{ background: 'white', border: '1px solid #e0e0e0', borderRadius: '8px', padding: '20px' }}>
        <svg width="100%" height="400" viewBox="0 0 1000 400" style={{ background: 'white' }}>
          {/* Staff lines */}
          <g id="staff">
            {[0, 1, 2, 3, 4].map(i => (
              <line
                key={i}
                x1="50"
                y1={150 + i * 10}
                x2="950"
                y2={150 + i * 10}
                stroke="black"
                strokeWidth="1"
              />
            ))}
          </g>

          {/* Clef */}
          <text x="60" y="170" fontSize="40" fontFamily="serif">𝄞</text>

          {/* Time signature */}
          <text x="100" y="165" fontSize="20" fontFamily="serif" textAnchor="middle">4</text>
          <text x="100" y="185" fontSize="20" fontFamily="serif" textAnchor="middle">4</text>

          {/* Notes */}
          {notes.map((note, index) => {
            const y = getNoteY(note.pitch, note.octave);
            const noteHead = getNoteHead(note.duration);

            return (
              <g key={index}>
                {/* Leger lines if needed */}
                {y < 150 && (
                  <>
                    {y <= 140 && <line x1={note.x - 10} y1={140} x2={note.x + 10} y2={140} stroke="black" strokeWidth="1" />}
                    {y <= 130 && <line x1={note.x - 10} y1={130} x2={note.x + 10} y2={130} stroke="black" strokeWidth="1" />}
                  </>
                )}
                {y > 190 && (
                  <>
                    {y >= 200 && <line x1={note.x - 10} y1={200} x2={note.x + 10} y2={200} stroke="black" strokeWidth="1" />}
                    {y >= 210 && <line x1={note.x - 10} y1={210} x2={note.x + 10} y2={210} stroke="black" strokeWidth="1" />}
                  </>
                )}

                {/* Accidental */}
                {note.accidental !== 'n' && (
                  <text
                    x={note.x - 15}
                    y={y + 5}
                    fontSize="16"
                    fontFamily="serif"
                  >
                    {note.accidental === 's' ? '♯' : '♭'}
                  </text>
                )}

                {/* Note head */}
                <ellipse
                  cx={note.x}
                  cy={y}
                  rx="6"
                  ry="4"
                  fill={noteHead === 'filled' ? 'black' : 'none'}
                  stroke="black"
                  strokeWidth="1.5"
                  transform={`rotate(-20 ${note.x} ${y})`}
                />

                {/* Stem */}
                {note.duration !== '1' && (
                  <line
                    x1={note.x + 5.5}
                    y1={y}
                    x2={note.x + 5.5}
                    y2={y < 170 ? y + 35 : y - 35}
                    stroke="black"
                    strokeWidth="1.5"
                  />
                )}

                {/* Flags for eighth and sixteenth notes */}
                {(note.duration === '8' || note.duration === '16') && (
                  <path
                    d={`M ${note.x + 5.5} ${y < 170 ? y + 35 : y - 35}
                        q 0 ${y < 170 ? -10 : 10} 10 ${y < 170 ? -5 : 5}`}
                    fill="none"
                    stroke="black"
                    strokeWidth="1.5"
                  />
                )}
                {note.duration === '16' && (
                  <path
                    d={`M ${note.x + 5.5} ${y < 170 ? y + 30 : y - 30}
                        q 0 ${y < 170 ? -10 : 10} 10 ${y < 170 ? -5 : 5}`}
                    fill="none"
                    stroke="black"
                    strokeWidth="1.5"
                  />
                )}

                {/* Note label */}
                <text
                  x={note.x}
                  y={y + 40}
                  fontSize="10"
                  textAnchor="middle"
                  fill="#666"
                >
                  {note.pitch}{note.octave}
                </text>
              </g>
            );
          })}

          {/* End barline */}
          <line x1="940" y1="150" x2="940" y2="190" stroke="black" strokeWidth="2" />
        </svg>
      </div>

      <div className="note-list" style={{ padding: '20px', background: '#f5f5f5', borderRadius: '8px', marginTop: '20px' }}>
        <h3>Note List</h3>
        {notes.length === 0 ? (
          <p style={{ color: '#666' }}>No notes added yet. Use the controls above to add notes.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {notes.map((note, index) => (
              <div
                key={index}
                style={{
                  padding: '5px 10px',
                  background: 'white',
                  borderRadius: '4px',
                  border: '1px solid #ddd'
                }}
              >
                {note.pitch}
                {note.accidental === 's' && '♯'}
                {note.accidental === 'f' && '♭'}
                {note.octave}
                {' - '}
                {note.duration === '1' && 'Whole'}
                {note.duration === '2' && 'Half'}
                {note.duration === '4' && 'Quarter'}
                {note.duration === '8' && 'Eighth'}
                {note.duration === '16' && '16th'}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ScoreEditorBasic;