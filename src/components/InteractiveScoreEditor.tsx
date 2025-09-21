import React, { useState, useRef } from 'react';

interface Note {
  pitch: string;
  octave: string;
  duration: string;
  accidental: string;
  x: number;
  y: number;
  id: string;
}

interface Chord {
  notes: Note[];
  duration: string;
  x: number;
  id: string;
}

type ScoreElement = Note | Chord;

const InteractiveScoreEditor: React.FC = () => {
  const [scoreElements, setScoreElements] = useState<ScoreElement[]>([]);
  const [duration, setDuration] = useState('quarter');
  const [accidental, setAccidental] = useState('none');
  const [hoveredPosition, setHoveredPosition] = useState<{x: number, y: number} | null>(null);
  const [nextX, setNextX] = useState(200);
  const svgRef = useRef<SVGSVGElement>(null);

  // Convert Y position to pitch and octave
  const yToPitch = (y: number): {pitch: string, octave: string} | null => {
    // Staff lines are at 60, 80, 100, 120, 140
    // Each line/space is 10 pixels
    const positions = [
      { y: 20, pitch: 'C', octave: '6' },
      { y: 30, pitch: 'B', octave: '5' },
      { y: 40, pitch: 'A', octave: '5' },
      { y: 50, pitch: 'G', octave: '5' },
      { y: 60, pitch: 'F', octave: '5' }, // Top line
      { y: 70, pitch: 'E', octave: '5' },
      { y: 80, pitch: 'D', octave: '5' }, // Line
      { y: 90, pitch: 'C', octave: '5' },
      { y: 100, pitch: 'B', octave: '4' }, // Middle line
      { y: 110, pitch: 'A', octave: '4' },
      { y: 120, pitch: 'G', octave: '4' }, // Line
      { y: 130, pitch: 'F', octave: '4' },
      { y: 140, pitch: 'E', octave: '4' }, // Bottom line
      { y: 150, pitch: 'D', octave: '4' },
      { y: 160, pitch: 'C', octave: '4' }, // Middle C
      { y: 170, pitch: 'B', octave: '3' },
      { y: 180, pitch: 'A', octave: '3' },
    ];

    // Find closest position
    let closest = positions[0];
    let minDiff = Math.abs(y - positions[0].y);

    for (const pos of positions) {
      const diff = Math.abs(y - pos.y);
      if (diff < minDiff) {
        minDiff = diff;
        closest = pos;
      }
    }

    // Only snap if within 8 pixels of a valid position
    if (minDiff <= 8) {
      return { pitch: closest.pitch, octave: closest.octave };
    }

    return null;
  };

  // Handle mouse move over staff
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Only show hover in the staff area
    if (x >= 180 && x <= 900 && y >= 20 && y <= 180) {
      const pitch = yToPitch(y);
      if (pitch) {
        // Snap to nearest line/space
        const positions = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180];
        const snappedY = positions.reduce((prev, curr) =>
          Math.abs(curr - y) < Math.abs(prev - y) ? curr : prev
        );

        // Check if we're hovering near an existing element
        let hoverX = nextX;
        for (const el of scoreElements) {
          const elX = 'notes' in el ? el.x : el.x;
          if (Math.abs(x - elX) < 20) {
            hoverX = elX; // Snap to existing element's x position
            break;
          }
        }

        setHoveredPosition({ x: hoverX, y: snappedY });
      } else {
        setHoveredPosition(null);
      }
    } else {
      setHoveredPosition(null);
    }
  };

  // Handle click on staff
  const handleStaffClick = (_e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || !hoveredPosition) return;

    const pitchData = yToPitch(hoveredPosition.y);
    if (!pitchData) return;

    // Use hovered position x which already snaps to existing notes
    const noteX = hoveredPosition.x;

    // Check if clicking on an existing note to remove it
    for (let i = 0; i < scoreElements.length; i++) {
      const element = scoreElements[i];
      const elX = 'notes' in element ? element.x : element.x;

      if (Math.abs(elX - noteX) < 5) {
        if ('notes' in element) {
          // It's a chord - check if we're clicking on an existing note in the chord
          const chord = element as Chord;
          const noteIndex = chord.notes.findIndex(n => Math.abs(n.y - hoveredPosition.y) < 5);

          if (noteIndex !== -1) {
            // Remove this note from the chord
            if (chord.notes.length === 2) {
              // Convert back to single note
              const remainingNote = chord.notes[noteIndex === 0 ? 1 : 0];
              const updatedElements = [...scoreElements];
              updatedElements[i] = remainingNote;
              setScoreElements(updatedElements);
            } else {
              // Remove note from chord
              const updatedChord: Chord = {
                ...chord,
                notes: chord.notes.filter((_, idx) => idx !== noteIndex)
              };
              const updatedElements = [...scoreElements];
              updatedElements[i] = updatedChord;
              setScoreElements(updatedElements);
            }
            // Clear hover position briefly to prevent immediate X display
            setHoveredPosition(null);
            return; // Exit after removing
          }
        } else {
          // Single note - check if clicking on it
          const note = element as Note;
          if (Math.abs(note.y - hoveredPosition.y) < 5) {
            // Remove this note
            const updatedElements = scoreElements.filter((_, idx) => idx !== i);
            setScoreElements(updatedElements);
            // Adjust nextX if this was the last element
            if (i === scoreElements.length - 1 && noteX !== nextX) {
              setNextX(noteX);
            }
            // Clear hover position briefly to prevent immediate X display
            setHoveredPosition(null);
            return; // Exit after removing
          }
        }
      }
    }

    // Not clicking on existing note - add new note
    const newNote: Note = {
      pitch: pitchData.pitch,
      octave: pitchData.octave,
      duration,
      accidental,
      x: noteX,
      y: hoveredPosition.y,
      id: Date.now().toString() + Math.random()
    };

    // Check if we should create/add to a chord at this position
    const existingAtX = scoreElements.filter(el => {
      const elX = 'notes' in el ? el.x : el.x;
      return Math.abs(elX - noteX) < 5;
    });

    if (existingAtX.length > 0 && noteX !== nextX) {
      // Adding to existing position - create or extend chord
      const existingElement = existingAtX[existingAtX.length - 1];

      if ('notes' in existingElement) {
        // Already a chord - add to it
        const updatedChord: Chord = {
          ...existingElement,
          notes: [...existingElement.notes, newNote]
        };
        const updatedElements = [...scoreElements];
        const index = scoreElements.indexOf(existingElement);
        updatedElements[index] = updatedChord;
        setScoreElements(updatedElements);
      } else {
        // Convert single note to chord
        const newChord: Chord = {
          notes: [existingElement as Note, newNote],
          duration: (existingElement as Note).duration,
          x: (existingElement as Note).x,
          id: Date.now().toString()
        };
        const updatedElements = [...scoreElements];
        const index = scoreElements.indexOf(existingElement);
        updatedElements[index] = newChord;
        setScoreElements(updatedElements);
      }
    } else {
      // Add single note at new position
      setScoreElements([...scoreElements, newNote]);
      if (noteX === nextX) {
        setNextX(nextX + getDurationSpacing(duration));
      }
    }

    // Clear hover position briefly after adding to prevent immediate X display
    setHoveredPosition(null);
    // Re-enable hover after a brief delay
    setTimeout(() => {
      // Mouse will naturally trigger handleMouseMove again
    }, 100);
  };


  // Get spacing based on duration
  const getDurationSpacing = (dur: string): number => {
    const spacings: {[key: string]: number} = {
      'whole': 120,
      'half': 90,
      'quarter': 60,
      'eighth': 45,
      'sixteenth': 35
    };
    return spacings[dur] || 60;
  };

  // Clear all
  const clearAll = () => {
    setScoreElements([]);
    setNextX(200);
  };

  // Remove last element
  const removeLast = () => {
    if (scoreElements.length > 0) {
      const lastElement = scoreElements[scoreElements.length - 1];
      const spacing = 'notes' in lastElement
        ? getDurationSpacing(lastElement.notes[0].duration)
        : getDurationSpacing(lastElement.duration);
      setNextX(Math.max(200, nextX - spacing));
      setScoreElements(scoreElements.slice(0, -1));
    }
  };

  // Render note head
  const renderNoteHead = (note: Note, key: string) => {
    const isHollow = note.duration === 'whole' || note.duration === 'half';

    return (
      <g key={key}>
        {/* Leger lines if needed */}
        {note.y >= 150 && (
          <line x1={note.x - 15} y1={160} x2={note.x + 15} y2={160} stroke="black" strokeWidth="1" />
        )}
        {note.y <= 50 && (
          <line x1={note.x - 15} y1={40} x2={note.x + 15} y2={40} stroke="black" strokeWidth="1" />
        )}

        {/* Accidental */}
        {note.accidental !== 'none' && (
          <text x={note.x - 20} y={note.y + 5} fontSize="16" fill="black">
            {note.accidental === 'sharp' ? '♯' : note.accidental === 'flat' ? '♭' : '♮'}
          </text>
        )}

        {/* Note head */}
        <ellipse
          cx={note.x}
          cy={note.y}
          rx="7"
          ry="5"
          fill={isHollow ? 'none' : 'black'}
          stroke="black"
          strokeWidth={isHollow ? "2" : "0"}
          transform={`rotate(-20 ${note.x} ${note.y})`}
        />
      </g>
    );
  };

  return (
    <div style={{ padding: '20px', background: 'white', minHeight: '100vh', color: 'black' }}>
      <h1 style={{ fontSize: '24px', marginBottom: '20px' }}>
        🎼 Interactive Score Editor
      </h1>

      {/* Controls */}
      <div style={{
        background: '#f5f5f5',
        padding: '20px',
        borderRadius: '10px',
        marginBottom: '20px'
      }}>
        <div style={{ display: 'flex', gap: '20px', marginBottom: '15px', flexWrap: 'wrap' }}>
          {/* Duration selector */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontSize: '14px', fontWeight: 'bold' }}>
              Duration:
            </label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              style={{
                padding: '8px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                fontSize: '14px'
              }}
            >
              <option value="whole">Whole ○</option>
              <option value="half">Half 𝅗𝅥</option>
              <option value="quarter">Quarter ♩</option>
              <option value="eighth">Eighth ♪</option>
              <option value="sixteenth">Sixteenth ♬</option>
            </select>
          </div>

          {/* Accidental selector */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontSize: '14px', fontWeight: 'bold' }}>
              Accidental:
            </label>
            <select
              value={accidental}
              onChange={(e) => setAccidental(e.target.value)}
              style={{
                padding: '8px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                fontSize: '14px'
              }}
            >
              <option value="none">None</option>
              <option value="sharp">Sharp ♯</option>
              <option value="flat">Flat ♭</option>
              <option value="natural">Natural ♮</option>
            </select>
          </div>


          {/* Action buttons */}
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={removeLast}
              style={{
                padding: '8px 15px',
                background: '#ff9800',
                color: 'white',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer'
              }}
            >
              Undo Last
            </button>

            <button
              onClick={clearAll}
              style={{
                padding: '8px 15px',
                background: '#f44336',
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

        <div style={{ fontSize: '13px', color: '#666' }}>
          <strong>Instructions:</strong> Click on the staff to place notes.
          {' '}Click on the same vertical position to build chords.
          {' '}Click on existing notes to remove them.
          {' '}Total: {scoreElements.length} elements
        </div>
      </div>

      {/* Staff */}
      <div style={{
        background: 'white',
        border: '2px solid #ddd',
        borderRadius: '10px',
        padding: '20px',
        overflow: 'auto'
      }}>
        <svg
          ref={svgRef}
          width="1000"
          height="200"
          style={{ cursor: 'crosshair' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredPosition(null)}
          onClick={handleStaffClick}
        >
          {/* Staff lines */}
          <g stroke="black" strokeWidth="1">
            <line x1="50" y1="60" x2="950" y2="60" />
            <line x1="50" y1="80" x2="950" y2="80" />
            <line x1="50" y1="100" x2="950" y2="100" />
            <line x1="50" y1="120" x2="950" y2="120" />
            <line x1="50" y1="140" x2="950" y2="140" />
          </g>

          {/* Bar lines */}
          <line x1="50" y1="60" x2="50" y2="140" stroke="black" strokeWidth="2" />
          <line x1="950" y1="60" x2="950" y2="140" stroke="black" strokeWidth="2" />

          {/* Clef */}
          <text x="65" y="110" fontSize="45" fill="black">𝄞</text>

          {/* Time signature */}
          <text x="120" y="85" fontSize="20" fill="black" textAnchor="middle">4</text>
          <text x="120" y="125" fontSize="20" fill="black" textAnchor="middle">4</text>

          {/* Hover preview */}
          {hoveredPosition && (() => {
            // Check if hovering over an existing note
            let isOverExisting = false;
            for (const element of scoreElements) {
              const elX = 'notes' in element ? element.x : element.x;
              if (Math.abs(elX - hoveredPosition.x) < 5) {
                if ('notes' in element) {
                  const chord = element as Chord;
                  isOverExisting = chord.notes.some(n => Math.abs(n.y - hoveredPosition.y) < 5);
                } else {
                  const note = element as Note;
                  isOverExisting = Math.abs(note.y - hoveredPosition.y) < 5;
                }
                if (isOverExisting) break;
              }
            }

            return (
              <g opacity={isOverExisting ? "0.6" : "0.4"}>
                {isOverExisting ? (
                  // Show X for delete
                  <g>
                    <line x1={hoveredPosition.x - 8} y1={hoveredPosition.y - 8}
                          x2={hoveredPosition.x + 8} y2={hoveredPosition.y + 8}
                          stroke="red" strokeWidth="2" />
                    <line x1={hoveredPosition.x - 8} y1={hoveredPosition.y + 8}
                          x2={hoveredPosition.x + 8} y2={hoveredPosition.y - 8}
                          stroke="red" strokeWidth="2" />
                  </g>
                ) : (
                  // Show preview note
                  renderNoteHead({
                    pitch: '',
                    octave: '',
                    duration,
                    accidental,
                    x: hoveredPosition.x,
                    y: hoveredPosition.y,
                    id: 'preview'
                  }, 'preview')
                )}
              </g>
            );
          })()}


          {/* Render score elements */}
          {scoreElements.map((element) => {
            if ('notes' in element) {
              // Render chord
              const chord = element as Chord;
              const minY = Math.min(...chord.notes.map(n => n.y));
              const maxY = Math.max(...chord.notes.map(n => n.y));
              const avgY = chord.notes.reduce((sum, n) => sum + n.y, 0) / chord.notes.length;
              const stemDirection = avgY > 100 ? 'down' : 'up';

              return (
                <g key={element.id}>
                  {chord.notes.map((note, noteIdx) => renderNoteHead(note, `${element.id}-${noteIdx}`))}

                  {/* Single stem for chord */}
                  {chord.duration !== 'whole' && (
                    <line
                      x1={stemDirection === 'up' ? chord.x + 7 : chord.x - 7}
                      y1={stemDirection === 'up' ? minY : maxY}
                      x2={stemDirection === 'up' ? chord.x + 7 : chord.x - 7}
                      y2={stemDirection === 'up' ? minY - 35 : maxY + 35}
                      stroke="black"
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Flags for eighth and sixteenth notes */}
                  {(chord.duration === 'eighth' || chord.duration === 'sixteenth') && (
                    <path
                      d={stemDirection === 'up'
                        ? `M ${chord.x + 7} ${minY - 35} q 0 15 12 10`
                        : `M ${chord.x - 7} ${maxY + 35} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                  )}
                  {chord.duration === 'sixteenth' && (
                    <path
                      d={stemDirection === 'up'
                        ? `M ${chord.x + 7} ${minY - 25} q 0 15 12 10`
                        : `M ${chord.x - 7} ${maxY + 25} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                  )}
                </g>
              );
            } else {
              // Render single note
              const note = element as Note;
              const stemDirection = note.y > 100 ? 'down' : 'up';

              return (
                <g key={element.id}>
                  {renderNoteHead(note, element.id)}

                  {/* Stem */}
                  {note.duration !== 'whole' && (
                    <line
                      x1={stemDirection === 'up' ? note.x + 7 : note.x - 7}
                      y1={note.y}
                      x2={stemDirection === 'up' ? note.x + 7 : note.x - 7}
                      y2={stemDirection === 'up' ? note.y - 35 : note.y + 35}
                      stroke="black"
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Flags */}
                  {(note.duration === 'eighth' || note.duration === 'sixteenth') && (
                    <path
                      d={stemDirection === 'up'
                        ? `M ${note.x + 7} ${note.y - 35} q 0 15 12 10`
                        : `M ${note.x - 7} ${note.y + 35} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                  )}
                  {note.duration === 'sixteenth' && (
                    <path
                      d={stemDirection === 'up'
                        ? `M ${note.x + 7} ${note.y - 25} q 0 15 12 10`
                        : `M ${note.x - 7} ${note.y + 25} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                  )}
                </g>
              );
            }
          })}

          {/* Next note position indicator */}
          <line
            x1={nextX}
            y1="50"
            x2={nextX}
            y2="150"
            stroke="#4CAF50"
            strokeWidth="1"
            strokeDasharray="3,3"
            opacity="0.5"
          />
        </svg>
      </div>

      {/* Score summary */}
      <div style={{
        marginTop: '20px',
        padding: '15px',
        background: '#f9f9f9',
        borderRadius: '10px'
      }}>
        <h3 style={{ fontSize: '18px', marginBottom: '10px' }}>Score Elements</h3>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {scoreElements.map((element) => (
            <div
              key={element.id}
              style={{
                padding: '5px 10px',
                background: 'notes' in element ? '#e8e4f3' : 'white',
                border: `1px solid ${'notes' in element ? '#9c27b0' : '#ccc'}`,
                borderRadius: '5px',
                fontSize: '12px'
              }}
            >
              {'notes' in element ? (
                `Chord: ${(element as Chord).notes.map(n => `${n.pitch}${n.octave}`).join('/')}`
              ) : (
                `${(element as Note).pitch}${(element as Note).octave}`
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default InteractiveScoreEditor;