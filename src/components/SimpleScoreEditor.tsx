import React, { useState } from 'react';

const SimpleScoreEditor: React.FC = () => {
  const [notes, setNotes] = useState<string[]>([]);
  const [pitch, setPitch] = useState('C');
  const [octave, setOctave] = useState('4');

  const addNote = () => {
    setNotes([...notes, `${pitch}${octave}`]);
  };

  return (
    <div style={{
      background: 'white',
      color: 'black',
      padding: '30px',
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1 style={{ color: 'black', fontSize: '28px', marginBottom: '30px' }}>
        🎼 Score Editor
      </h1>

      <div style={{
        background: '#f0f0f0',
        padding: '20px',
        borderRadius: '10px',
        marginBottom: '30px'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>Add Notes</h3>

        <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', color: '#333' }}>
              Pitch:
            </label>
            <select
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              style={{
                padding: '5px 10px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white'
              }}
            >
              <option>C</option>
              <option>D</option>
              <option>E</option>
              <option>F</option>
              <option>G</option>
              <option>A</option>
              <option>B</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '5px', color: '#333' }}>
              Octave:
            </label>
            <select
              value={octave}
              onChange={(e) => setOctave(e.target.value)}
              style={{
                padding: '5px 10px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white'
              }}
            >
              <option>3</option>
              <option>4</option>
              <option>5</option>
              <option>6</option>
            </select>
          </div>

          <div style={{ alignSelf: 'flex-end' }}>
            <button
              onClick={addNote}
              style={{
                padding: '8px 20px',
                fontSize: '16px',
                background: '#007bff',
                color: 'white',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer'
              }}
            >
              Add Note
            </button>
          </div>

          <div style={{ alignSelf: 'flex-end' }}>
            <button
              onClick={() => setNotes([])}
              style={{
                padding: '8px 20px',
                fontSize: '16px',
                background: '#dc3545',
                color: 'white',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer'
              }}
            >
              Clear All
            </button>
          </div>
        </div>
      </div>

      <div style={{
        background: 'white',
        border: '2px solid #ddd',
        borderRadius: '10px',
        padding: '20px',
        marginBottom: '30px'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>Musical Staff</h3>

        <svg
          width="800"
          height="200"
          viewBox="0 0 800 200"
          style={{ display: 'block', margin: '0 auto' }}
        >
          {/* Background */}
          <rect x="0" y="0" width="800" height="200" fill="white" />

          {/* Staff lines */}
          <g stroke="black" strokeWidth="2">
            <line x1="50" y1="60" x2="750" y2="60" />
            <line x1="50" y1="80" x2="750" y2="80" />
            <line x1="50" y1="100" x2="750" y2="100" />
            <line x1="50" y1="120" x2="750" y2="120" />
            <line x1="50" y1="140" x2="750" y2="140" />
          </g>

          {/* Clef */}
          <text x="60" y="110" fontSize="50" fill="black">𝄞</text>

          {/* Notes */}
          {notes.map((note, index) => {
            const x = 150 + (index * 50);
            // Staff lines are at y: 60, 80, 100, 120, 140 (top to bottom)
            // In treble clef these represent: F5, D5, B4, G4, E4
            const pitchMap: {[key: string]: number} = {
              // Below the staff
              'C3': 210,
              'D3': 200,
              'E3': 190,
              'F3': 180,
              'G3': 170,
              'A3': 160,
              'B3': 150,

              // Staff area
              'C4': 150,  // Leger line below staff (middle C)
              'D4': 145,  // Space below bottom line
              'E4': 140,  // Bottom line (5th line)
              'F4': 130,  // Space
              'G4': 120,  // 4th line
              'A4': 110,  // Space
              'B4': 100,  // 3rd line (middle)
              'C5': 90,   // Space
              'D5': 80,   // 2nd line
              'E5': 70,   // Space
              'F5': 60,   // Top line (1st line)
              'G5': 50,   // Space above staff

              // Above the staff
              'A5': 40,   // Leger line space
              'B5': 30,
              'C6': 20
            };
            const y = pitchMap[note] || 100;

            return (
              <g key={index}>
                {/* Add leger lines if needed */}
                {note === 'C4' && (
                  <line x1={x - 12} y1={150} x2={x + 12} y2={150} stroke="black" strokeWidth="2" />
                )}
                {(note === 'A5' || note === 'B5' || note === 'C6') && (
                  <line x1={x - 12} y1={40} x2={x + 12} y2={40} stroke="black" strokeWidth="2" />
                )}
                {(note === 'C6') && (
                  <line x1={x - 12} y1={20} x2={x + 12} y2={20} stroke="black" strokeWidth="2" />
                )}

                {/* Note head */}
                <circle cx={x} cy={y} r="8" fill="black" />

                {/* Stem */}
                <line x1={x + 8} y1={y} x2={x + 8} y2={y - 30} stroke="black" strokeWidth="2" />

                {/* Note label */}
                <text x={x} y={180} textAnchor="middle" fontSize="12" fill="black">
                  {note}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div style={{
        background: '#e8f4f8',
        border: '2px solid #bee5eb',
        borderRadius: '10px',
        padding: '20px'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>
          Your Notes ({notes.length})
        </h3>
        {notes.length === 0 ? (
          <p style={{ color: '#666' }}>No notes added yet. Click "Add Note" to start!</p>
        ) : (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {notes.map((note, index) => (
              <span
                key={index}
                style={{
                  background: 'white',
                  padding: '5px 10px',
                  borderRadius: '5px',
                  border: '1px solid #ccc',
                  color: 'black'
                }}
              >
                {note}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SimpleScoreEditor;