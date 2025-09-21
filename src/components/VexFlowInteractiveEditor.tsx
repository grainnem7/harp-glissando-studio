import React, { useState, useRef, useEffect } from 'react';
import Vex from 'vexflow';

interface Note {
  pitch: string;
  octave: string;
  duration: string;
  accidental: string;
  x: number;
  y: number;
  id: string;
  measureIndex?: number;
  isRest?: boolean;
}

interface Chord {
  notes: Note[];
  duration: string;
  x: number;
  id: string;
  measureIndex?: number;
}

type ScoreElement = Note | Chord;

const VF = Vex.Flow;

const VexFlowInteractiveEditor: React.FC = () => {
  const [scoreElements, setScoreElements] = useState<ScoreElement[]>([]);
  const [duration, setDuration] = useState('quarter');
  const [accidental, setAccidental] = useState('none');
  const [isRestMode, setIsRestMode] = useState(false);
  const [hoveredPosition, setHoveredPosition] = useState<{x: number, y: number} | null>(null);
  const [nextX, setNextX] = useState(200);
  const [initialTimeSignature, setInitialTimeSignature] = useState({ top: 4, bottom: 4 });
  const [currentTimeSignature, setCurrentTimeSignature] = useState({ top: 4, bottom: 4 });
  const [timeSignatureLocked, setTimeSignatureLocked] = useState(false);
  const [measureLocked, setMeasureLocked] = useState(false); // Lock within current measure
  const [currentMeasureBeats, setCurrentMeasureBeats] = useState(0);
  const [measureTimeSignatures, setMeasureTimeSignatures] = useState<Array<{x: number, top: number, bottom: number}>>([]);
  const [pendingTimeSignature, setPendingTimeSignature] = useState({ top: 4, bottom: 4 });
  const outputRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // Render the score with VexFlow
  useEffect(() => {
    if (!outputRef.current) return;

    outputRef.current.innerHTML = '';

    try {
      // Create renderer
      const renderer = new VF.Renderer(outputRef.current, VF.Renderer.Backends.SVG);
      renderer.resize(1000, 200);
      const context = renderer.getContext();
      context.setFont("Arial", 10);

      // Draw main staff with clef and initial time signature
      const stave = new VF.Stave(50, 40, 900);
      stave.addClef("treble").addTimeSignature(`${initialTimeSignature.top}/${initialTimeSignature.bottom}`);
      stave.setContext(context).draw();

      // Draw additional time signatures at measure boundaries
      measureTimeSignatures.forEach(mts => {
        try {
          // Create a TimeSignature directly and position it
          const timeSignature = new VF.TimeSignature(`${mts.top}/${mts.bottom}`);
          timeSignature.setContext(context);

          // Position the time signature
          timeSignature.setX(mts.x);
          timeSignature.setStave(stave); // Associate with the main stave for proper positioning

          // Draw the time signature
          timeSignature.draw();

          console.log('Drew time signature at x:', mts.x, 'TS:', `${mts.top}/${mts.bottom}`);
        } catch (err) {
          console.error('Error drawing time signature:', err);
        }
      });

      // Calculate and draw bar lines at measure boundaries
      let accumulatedBeats = 0;
      let currentTS = initialTimeSignature;
      const barLines: number[] = [];

      scoreElements.forEach((element, index) => {
        const elementDuration = 'notes' in element ? element.notes[0].duration : element.duration;
        const elementBeats = getDurationBeats(elementDuration) * (4 / currentTS.bottom);
        const elementX = 'notes' in element ? element.x : element.x;
        const elementSpacing = getDurationSpacing(elementDuration);

        // Calculate beats BEFORE this note
        const beatsBeforeNote = accumulatedBeats;
        // Calculate beats AFTER this note
        accumulatedBeats += elementBeats;

        const beatsPerMeasure = currentTS.top * (4 / currentTS.bottom);

        // Check if this note completes or exceeds the measure
        if (accumulatedBeats >= beatsPerMeasure && beatsBeforeNote < beatsPerMeasure) {
          // This note completes the measure - place bar line after it
          const barX = elementX + elementSpacing;

          // Place bar line close to the last note of the measure
          // The bar line should be about 10px after the last note ends
          const adjustedBarX = barX + 10;
          barLines.push(adjustedBarX);

          // Reset beat counter for next measure
          accumulatedBeats = accumulatedBeats - beatsPerMeasure;

          // Check for time signature change at this bar position
          const barPosition = elementX + elementSpacing;
          const nextTS = measureTimeSignatures.find(mts =>
            Math.abs(mts.x - barPosition) < 50
          );
          if (nextTS) {
            currentTS = { top: nextTS.top, bottom: nextTS.bottom };
            console.log('Applied time signature change at bar:', currentTS);
          }
        }
      });

      // Draw all bar lines
      barLines.forEach(barX => {
        context.beginPath();
        context.moveTo(barX, 40);
        context.lineTo(barX, 120);
        context.strokeStyle = '#333';
        context.lineWidth = 1.5;
        context.stroke();
      });

      // Render notes with VexFlow
      scoreElements.forEach((element) => {
        try {
          const xPos = 'notes' in element ? element.x : element.x;

          // Create a mini stave for this note/chord
          const noteStave = new VF.Stave(xPos - 30, 40, 80);
          noteStave.setContext(context);

          let staveNote;

          if ('notes' in element) {
            // Create chord
            const chord = element as Chord;
            const keys = chord.notes.map(n => `${n.pitch.toLowerCase()}/${n.octave}`);

            staveNote = new VF.StaveNote({
              clef: "treble",
              keys: keys,
              duration: mapDuration(chord.duration)
            });

            // Add accidentals
            chord.notes.forEach((note, idx) => {
              if (note.accidental !== 'none') {
                const acc = mapAccidental(note.accidental);
                if (acc) staveNote.addModifier(new VF.Accidental(acc), idx);
              }
            });
          } else {
            // Create single note
            const note = element as Note;
            const key = note.isRest ? 'b/4' : `${note.pitch.toLowerCase()}/${note.octave}`;
            const dur = note.isRest ? mapDuration(note.duration) + 'r' : mapDuration(note.duration);

            staveNote = new VF.StaveNote({
              clef: "treble",
              keys: [key],
              duration: dur
            });

            // Add accidental if not a rest
            if (!note.isRest && note.accidental !== 'none') {
              const acc = mapAccidental(note.accidental);
              if (acc) staveNote.addModifier(new VF.Accidental(acc), 0);
            }
          }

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
          console.error('Error rendering element:', element, err);
        }
      });

    } catch (error: any) {
      console.error('Error rendering score:', error);
    }
  }, [scoreElements, measureTimeSignatures, initialTimeSignature, nextX]);

  // Map duration names to VexFlow format
  const mapDuration = (duration: string): string => {
    const map: {[key: string]: string} = {
      'whole': 'w',
      'half': 'h',
      'quarter': 'q',
      'eighth': '8',
      'sixteenth': '16'
    };
    return map[duration] || 'q';
  };

  // Map accidental names to VexFlow format
  const mapAccidental = (accidental: string): string | null => {
    const map: {[key: string]: string} = {
      'sharp': '#',
      'flat': 'b',
      'natural': 'n'
    };
    return map[accidental] || null;
  };

  // Convert Y position to pitch and octave (EXACT same as original)
  const yToPitch = (y: number): {pitch: string, octave: string} | null => {
    const positions = [
      { y: 20, pitch: 'C', octave: '6' },
      { y: 30, pitch: 'B', octave: '5' },
      { y: 40, pitch: 'A', octave: '5' },
      { y: 50, pitch: 'G', octave: '5' },
      { y: 60, pitch: 'F', octave: '5' },
      { y: 70, pitch: 'E', octave: '5' },
      { y: 80, pitch: 'D', octave: '5' },
      { y: 90, pitch: 'C', octave: '5' },
      { y: 100, pitch: 'B', octave: '4' },
      { y: 110, pitch: 'A', octave: '4' },
      { y: 120, pitch: 'G', octave: '4' },
      { y: 130, pitch: 'F', octave: '4' },
      { y: 140, pitch: 'E', octave: '4' },
      { y: 150, pitch: 'D', octave: '4' },
      { y: 160, pitch: 'C', octave: '4' },
      { y: 170, pitch: 'B', octave: '3' },
      { y: 180, pitch: 'A', octave: '3' },
    ];

    let closest = positions[0];
    let minDiff = Math.abs(y - positions[0].y);

    for (const pos of positions) {
      const diff = Math.abs(y - pos.y);
      if (diff < minDiff) {
        minDiff = diff;
        closest = pos;
      }
    }

    if (minDiff <= 15) { // Increased tolerance for easier clicking
      return { pitch: closest.pitch, octave: closest.octave };
    }

    return null;
  };

  // Handle mouse move (EXACT same logic as original)
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!overlayRef.current) return;
    if (isRestMode) {
      setHoveredPosition(null);
      return; // Don't show hover preview in rest mode
    }

    const rect = overlayRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Scale to 1000x200 SVG coordinates
    const svgX = (x / rect.width) * 1000;
    const svgY = (y / rect.height) * 200;

    if (svgX >= 180 && svgX <= 900 && svgY >= 20 && svgY <= 180) {
      const pitch = yToPitch(svgY);
      if (pitch) {
        const positions = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180];
        const snappedY = positions.reduce((prev, curr) =>
          Math.abs(curr - svgY) < Math.abs(prev - svgY) ? curr : prev
        );

        let hoverX = nextX;
        for (const el of scoreElements) {
          const elX = 'notes' in el ? el.x : el.x;
          if (Math.abs(svgX - elX) < 20) {
            hoverX = elX;
            break;
          }
        }

        setHoveredPosition({ x: hoverX, y: snappedY });

        // Check if we're at the start of a new measure with no notes
        if (hoverX === nextX && currentMeasureBeats === 0 && measureLocked) {
          // Unlock for new measure
          setMeasureLocked(false);
        }
      } else {
        setHoveredPosition(null);
      }
    } else {
      setHoveredPosition(null);
    }
  };

  // Handle click (EXACT same logic as original)
  const handleStaffClick = (_e: React.MouseEvent<HTMLDivElement>) => {
    if (!overlayRef.current || !hoveredPosition) return;

    // In rest mode, clicking the staff does nothing - use the rest button instead
    if (isRestMode) return;

    const pitchData = yToPitch(hoveredPosition.y);
    if (!pitchData) return;

    const noteX = hoveredPosition.x;

    // Initialize adjustedNoteX early (before it's used)
    let adjustedNoteX = noteX;

    // Check if clicking on existing note to remove it
    for (let i = 0; i < scoreElements.length; i++) {
      const element = scoreElements[i];
      const elX = 'notes' in element ? element.x : element.x;

      if (Math.abs(elX - noteX) < 5) {
        if ('notes' in element) {
          const chord = element as Chord;
          const noteIndex = chord.notes.findIndex(n => Math.abs(n.y - hoveredPosition.y) < 5);

          if (noteIndex !== -1) {
            if (chord.notes.length === 2) {
              const remainingNote = chord.notes[noteIndex === 0 ? 1 : 0];
              const updatedElements = [...scoreElements];
              updatedElements[i] = remainingNote;
              setScoreElements(updatedElements);
            } else {
              const updatedChord: Chord = {
                ...chord,
                notes: chord.notes.filter((_, idx) => idx !== noteIndex)
              };
              const updatedElements = [...scoreElements];
              updatedElements[i] = updatedChord;
              setScoreElements(updatedElements);
            }
            setHoveredPosition(null);
            return;
          }
        } else {
          const note = element as Note;
          if (Math.abs(note.y - hoveredPosition.y) < 5) {
            const updatedElements = scoreElements.filter((_, idx) => idx !== i);
            setScoreElements(updatedElements);
            if (i === scoreElements.length - 1 && noteX !== nextX) {
              setNextX(noteX);
            }
            setHoveredPosition(null);
            return;
          }
        }
      }
    }

    // Add new note with adjusted position
    const newNote: Note = {
      pitch: pitchData.pitch,
      octave: pitchData.octave,
      duration,
      accidental,
      x: adjustedNoteX,
      y: hoveredPosition.y,
      id: Date.now().toString() + Math.random()
    };

    // Check for chord building
    const existingAtX = scoreElements.filter(el => {
      const elX = 'notes' in el ? el.x : el.x;
      return Math.abs(elX - adjustedNoteX) < 5;
    });

    if (existingAtX.length > 0 && noteX !== nextX) { // Use original noteX for comparison
      const existingElement = existingAtX[existingAtX.length - 1];

      if ('notes' in existingElement) {
        const updatedChord: Chord = {
          ...existingElement,
          notes: [...existingElement.notes, newNote]
        };
        const updatedElements = [...scoreElements];
        const index = scoreElements.indexOf(existingElement);
        updatedElements[index] = updatedChord;
        setScoreElements(updatedElements);
      } else {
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
      setScoreElements([...scoreElements, newNote]);
      if (noteX === nextX) { // Use original noteX to check if we're at the next position
        // Calculate next position with bar line spacing if needed
        const noteDurationBeats = getDurationBeats(duration) * (4 / currentTimeSignature.bottom);
        const newBeatCount = currentMeasureBeats + noteDurationBeats;
        const beatsPerMeasure = currentTimeSignature.top * (4 / currentTimeSignature.bottom);

        let nextPosition = adjustedNoteX + getDurationSpacing(duration); // Use adjustedNoteX for calculating next position

        // If this note completes the measure, add extra space for the bar line
        if (newBeatCount >= beatsPerMeasure) {
          nextPosition += 35; // Add more space after bar line for next measure (10px for bar + 25px after)
        }

        setNextX(nextPosition);
      }
    }

    // Lock initial time signature after first note
    if (!timeSignatureLocked) {
      setTimeSignatureLocked(true);
    }

    // Check if this is the first note of a new measure and apply pending time signature
    if (currentMeasureBeats === 0 && !measureLocked) {
      // Apply pending time signature at the start of the new measure if different
      if (pendingTimeSignature.top !== currentTimeSignature.top ||
          pendingTimeSignature.bottom !== currentTimeSignature.bottom) {
        // Place time signature right after where the previous bar line would be
        // The bar line is 35px before noteX (10px bar + 25px space), so TS goes right after the bar
        setMeasureTimeSignatures(prev => [...prev,
          { x: noteX - 20, top: pendingTimeSignature.top, bottom: pendingTimeSignature.bottom }]); // Place TS after bar line
        setCurrentTimeSignature(pendingTimeSignature);
        console.log('Applied new time signature at start of measure, x:', noteX - 20, 'TS:', `${pendingTimeSignature.top}/${pendingTimeSignature.bottom}`);

        // Add extra space after the time signature
        const extraSpace = 30; // Space for time signature display
        adjustedNoteX = noteX + extraSpace; // Adjust the current note position
        setNextX(nextX + extraSpace);
      }
    }

    // Always lock measure when adding notes
    setMeasureLocked(true);

    // Update measure beat count using the CURRENT time signature (which may have just changed)
    const noteDurationBeats = getDurationBeats(duration) * (4 / currentTimeSignature.bottom);
    const newBeatCount = currentMeasureBeats + noteDurationBeats;
    const beatsPerMeasure = currentTimeSignature.top * (4 / currentTimeSignature.bottom);

    if (newBeatCount >= beatsPerMeasure) {
      // This note completes or overflows the measure
      const overflow = newBeatCount - beatsPerMeasure;

      if (overflow > 0) {
        // Note overflows into next measure
        setCurrentMeasureBeats(overflow);
        // Keep locked since we're starting the next measure with a note
        setMeasureLocked(true);
      } else {
        // Note exactly completes the measure
        setCurrentMeasureBeats(0);
        // Unlock for the next measure after a short delay
        setTimeout(() => {
          setMeasureLocked(false);
        }, 100);
      }
    } else {
      // Still within the current measure
      setCurrentMeasureBeats(newBeatCount);
    }

    setHoveredPosition(null);
    setTimeout(() => {}, 100);
  };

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

  const getDurationBeats = (dur: string): number => {
    const beats: {[key: string]: number} = {
      'whole': 4,
      'half': 2,
      'quarter': 1,
      'eighth': 0.5,
      'sixteenth': 0.25
    };
    return beats[dur] || 1;
  };

  // Add rest button handler
  const addRest = () => {
    let adjustedRestX = nextX;
    // Check if this is the first element of a new measure and apply pending time signature
    if (currentMeasureBeats === 0 && !measureLocked) {
      // Apply pending time signature at the start of the new measure if different
      if (pendingTimeSignature.top !== currentTimeSignature.top ||
          pendingTimeSignature.bottom !== currentTimeSignature.bottom) {
        // Place time signature right after where the previous bar line would be
        setMeasureTimeSignatures(prev => [...prev,
          { x: nextX - 20, top: pendingTimeSignature.top, bottom: pendingTimeSignature.bottom }]);
        setCurrentTimeSignature(pendingTimeSignature);
        console.log('Applied new time signature at start of measure (rest), x:', nextX - 20, 'TS:', `${pendingTimeSignature.top}/${pendingTimeSignature.bottom}`);

        // Add extra space after the time signature
        const extraSpace = 30;
        adjustedRestX = nextX + extraSpace;
        setNextX(nextX + extraSpace);
      }
    }

    const restNote: Note = {
      pitch: 'B',
      octave: '4',
      duration,
      accidental: 'none',
      x: adjustedRestX,
      y: 100, // Middle line
      id: Date.now().toString() + Math.random(),
      isRest: true
    };

    setScoreElements([...scoreElements, restNote]);

    // Lock initial time signature after first element
    if (!timeSignatureLocked) {
      setTimeSignatureLocked(true);
    }

    // Lock measure when adding elements
    setMeasureLocked(true);

    // Update measure tracking using CURRENT time signature (which may have just changed)
    const noteDurationBeats = getDurationBeats(duration) * (4 / currentTimeSignature.bottom);
    const newBeatCount = currentMeasureBeats + noteDurationBeats;
    const beatsPerMeasure = currentTimeSignature.top * (4 / currentTimeSignature.bottom);

    let nextPosition = adjustedRestX + getDurationSpacing(duration);

    // If this rest completes the measure, add extra space for the bar line
    if (newBeatCount >= beatsPerMeasure) {
      nextPosition += 35; // Add more space after bar line for next measure (10px for bar + 25px after)
      setCurrentMeasureBeats(newBeatCount % beatsPerMeasure);
      setTimeout(() => {
        setMeasureLocked(false);
      }, 100);
    } else {
      setCurrentMeasureBeats(newBeatCount);
    }

    setNextX(nextPosition);
  };

  const clearAll = () => {
    setScoreElements([]);
    setNextX(200);
    setCurrentMeasureBeats(0);
    setTimeSignatureLocked(false);
    setMeasureLocked(false);
    setMeasureTimeSignatures([]);
    setCurrentTimeSignature(initialTimeSignature);
    setPendingTimeSignature(initialTimeSignature);
  };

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

  return (
    <div style={{ padding: '20px', background: 'white', minHeight: '100vh', color: 'black' }}>
      <h1 style={{ fontSize: '24px', marginBottom: '20px' }}>
        🎼 Interactive Score Editor (VexFlow Rendering)
      </h1>

      {/* Controls - Visual note input panel */}
      <div style={{
        background: '#f5f5f5',
        padding: '15px',
        borderRadius: '10px',
        marginBottom: '20px'
      }}>
        {/* Note/Rest Mode Toggle */}
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 'bold' }}>
            Input Mode:
          </label>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
            <button
              onClick={() => setIsRestMode(false)}
              style={{
                padding: '6px 20px',
                background: !isRestMode ? '#4CAF50' : '#f0f0f0',
                color: !isRestMode ? 'white' : '#666',
                border: `2px solid ${!isRestMode ? '#4CAF50' : '#ddd'}`,
                borderRadius: '5px',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 'bold',
                transition: 'all 0.2s ease'
              }}
            >
              Notes
            </button>
            <button
              onClick={() => setIsRestMode(true)}
              style={{
                padding: '6px 20px',
                background: isRestMode ? '#9C27B0' : '#f0f0f0',
                color: isRestMode ? 'white' : '#666',
                border: `2px solid ${isRestMode ? '#9C27B0' : '#ddd'}`,
                borderRadius: '5px',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 'bold',
                transition: 'all 0.2s ease'
              }}
            >
              Rests
            </button>
          </div>
        </div>

        {/* Duration Selector (for both notes and rests) */}
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 'bold' }}>
            {isRestMode ? 'Rest Duration:' : 'Note Duration:'}
          </label>
          <div style={{ display: 'flex', gap: '5px' }}>
            {[
              { value: 'whole', noteLabel: '𝅝', restLabel: '𝄻', name: 'Whole' },
              { value: 'half', noteLabel: '𝅗𝅥', restLabel: '𝄼', name: 'Half' },
              { value: 'quarter', noteLabel: '♩', restLabel: '𝄽', name: 'Quarter' },
              { value: 'eighth', noteLabel: '♪', restLabel: '𝄾', name: 'Eighth' },
              { value: 'sixteenth', noteLabel: '𝅘𝅥𝅯', restLabel: '𝄿', name: '16th' }
            ].map(dur => (
              <button
                key={dur.value}
                onClick={() => {
                  setDuration(dur.value);
                  if (isRestMode) {
                    // Immediately add a rest when clicked in rest mode
                    const restNote: Note = {
                      pitch: 'B',
                      octave: '4',
                      duration: dur.value,
                      accidental: 'none',
                      x: nextX,
                      y: 100,
                      id: Date.now().toString() + Math.random(),
                      isRest: true
                    };
                    setScoreElements([...scoreElements, restNote]);

                    const noteDurationBeats = getDurationBeats(dur.value) * (4 / currentTimeSignature.bottom);
                    const newBeatCount = currentMeasureBeats + noteDurationBeats;
                    const beatsPerMeasure = currentTimeSignature.top * (4 / currentTimeSignature.bottom);

                    let nextPosition = nextX + getDurationSpacing(dur.value);

                    if (newBeatCount >= beatsPerMeasure) {
                      nextPosition += 35;
                      setCurrentMeasureBeats(newBeatCount % beatsPerMeasure);
                      setTimeout(() => {
                        setMeasureLocked(false);
                      }, 100);
                    } else {
                      setCurrentMeasureBeats(newBeatCount);
                    }

                    setNextX(nextPosition);
                  }
                }}
                style={{
                  padding: '8px 12px',
                  background: duration === dur.value ? (isRestMode ? '#9C27B0' : '#4CAF50') : 'white',
                  color: duration === dur.value ? 'white' : 'black',
                  border: `2px solid ${duration === dur.value ? (isRestMode ? '#9C27B0' : '#4CAF50') : '#ccc'}`,
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontSize: '20px',
                  minWidth: '50px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '2px',
                  transition: 'all 0.2s ease'
                }}
                title={dur.name}
                onMouseEnter={(e) => {
                  if (duration !== dur.value) {
                    e.currentTarget.style.transform = 'scale(1.05)';
                    e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,0,0,0.2)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <span style={{ fontSize: '24px', lineHeight: '1' }}>
                  {isRestMode ? dur.restLabel : dur.noteLabel}
                </span>
                <span style={{ fontSize: '10px', lineHeight: '1' }}>{dur.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Accidental Selector with Visual Icons - only show when in note mode */}
        {!isRestMode && (
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', fontWeight: 'bold' }}>
              Accidentals:
            </label>
            <div style={{ display: 'flex', gap: '5px' }}>
              {[
                { value: 'none', label: '—', name: 'None' },
                { value: 'sharp', label: '♯', name: 'Sharp' },
                { value: 'flat', label: '♭', name: 'Flat' },
                { value: 'natural', label: '♮', name: 'Natural' }
              ].map(acc => (
              <button
                key={acc.value}
                onClick={() => setAccidental(acc.value)}
                style={{
                  padding: '8px 12px',
                  background: accidental === acc.value ? '#2196F3' : 'white',
                  color: accidental === acc.value ? 'white' : 'black',
                  border: `2px solid ${accidental === acc.value ? '#2196F3' : '#ccc'}`,
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontSize: '20px',
                  minWidth: '50px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '2px',
                  transition: 'all 0.2s ease'
                }}
                title={acc.name}
                onMouseEnter={(e) => {
                  if (accidental !== acc.value) {
                    e.currentTarget.style.transform = 'scale(1.05)';
                    e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,0,0,0.2)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <span style={{ fontSize: '24px', lineHeight: '1' }}>{acc.label}</span>
                <span style={{ fontSize: '10px', lineHeight: '1' }}>{acc.name}</span>
              </button>
            ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '20px', marginBottom: '15px', flexWrap: 'wrap' }}>
          {/* Time Signature */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontSize: '14px', fontWeight: 'bold' }}>
              {timeSignatureLocked ?
                (measureLocked ? 'Next Bar Time Sig (locked):' : 'Next Bar Time Signature:') :
                'Initial Time Signature:'}
            </label>
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <select
                value={timeSignatureLocked ? pendingTimeSignature.top : initialTimeSignature.top}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  if (timeSignatureLocked) {
                    if (!measureLocked) {
                      setPendingTimeSignature({...pendingTimeSignature, top: val});
                    }
                  } else {
                    setInitialTimeSignature({...initialTimeSignature, top: val});
                    setCurrentTimeSignature({...initialTimeSignature, top: val});
                    setPendingTimeSignature({...initialTimeSignature, top: val});
                  }
                }}
                disabled={timeSignatureLocked && measureLocked}
                style={{
                  padding: '8px',
                  border: '2px solid #ccc',
                  borderRadius: '5px',
                  background: (timeSignatureLocked && measureLocked) ? '#e0e0e0' : 'white',
                  fontSize: '14px',
                  width: '60px',
                  cursor: (timeSignatureLocked && measureLocked) ? 'not-allowed' : 'pointer'
                }}
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
                <option value={5}>5</option>
                <option value={6}>6</option>
                <option value={7}>7</option>
                <option value={8}>8</option>
              </select>
              <span style={{ fontSize: '20px' }}>/</span>
              <select
                value={timeSignatureLocked ? pendingTimeSignature.bottom : initialTimeSignature.bottom}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  if (timeSignatureLocked) {
                    if (!measureLocked) {
                      setPendingTimeSignature({...pendingTimeSignature, bottom: val});
                    }
                  } else {
                    setInitialTimeSignature({...initialTimeSignature, bottom: val});
                    setCurrentTimeSignature({...initialTimeSignature, bottom: val});
                    setPendingTimeSignature({...initialTimeSignature, bottom: val});
                  }
                }}
                disabled={timeSignatureLocked && measureLocked}
                style={{
                  padding: '8px',
                  border: '2px solid #ccc',
                  borderRadius: '5px',
                  background: (timeSignatureLocked && measureLocked) ? '#e0e0e0' : 'white',
                  fontSize: '14px',
                  width: '60px',
                  cursor: (timeSignatureLocked && measureLocked) ? 'not-allowed' : 'pointer'
                }}
              >
                <option value={2}>2</option>
                <option value={4}>4</option>
                <option value={8}>8</option>
                <option value={16}>16</option>
              </select>
              {timeSignatureLocked && (
                <span style={{ fontSize: '12px', color: '#666', marginLeft: '10px' }}>
                  {measureLocked ?
                    `(Current: ${currentTimeSignature.top}/${currentTimeSignature.bottom} 🔒)` :
                    `(Current: ${currentTimeSignature.top}/${currentTimeSignature.bottom}, ✅ Ready for new bar)`
                  }
                </span>
              )}
            </div>
          </div>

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
          {' '}Time signature changes apply at the start of new bars.
          {' '}Total: {scoreElements.length} elements
        </div>
      </div>

      {/* Staff area */}
      <div style={{
        background: 'white',
        border: '2px solid #ddd',
        borderRadius: '10px',
        padding: '20px',
        overflow: 'auto',
        position: 'relative'
      }}>
        {/* VexFlow rendered output */}
        <div ref={outputRef} style={{ width: '1000px', height: '200px' }} />

        {/* Invisible overlay for interaction */}
        <div
          ref={overlayRef}
          style={{
            position: 'absolute',
            top: '20px',
            left: '20px',
            width: '1000px',
            height: '200px',
            cursor: 'crosshair',
            zIndex: 10
          }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredPosition(null)}
          onClick={handleStaffClick}
        />

        {/* Hover preview and next position indicator */}
        {(hoveredPosition || nextX) && (
          <svg
            style={{
              position: 'absolute',
              top: '20px',
              left: '20px',
              width: '1000px',
              height: '200px',
              pointerEvents: 'none',
              zIndex: 11
            }}
            viewBox="0 0 1000 200"
          >
            {/* Hover preview */}
            {hoveredPosition && (() => {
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
                    <g>
                      <line x1={hoveredPosition.x - 8} y1={hoveredPosition.y - 8}
                            x2={hoveredPosition.x + 8} y2={hoveredPosition.y + 8}
                            stroke="red" strokeWidth="2" />
                      <line x1={hoveredPosition.x - 8} y1={hoveredPosition.y + 8}
                            x2={hoveredPosition.x + 8} y2={hoveredPosition.y - 8}
                            stroke="red" strokeWidth="2" />
                    </g>
                  ) : (
                    <ellipse
                      cx={hoveredPosition.x}
                      cy={hoveredPosition.y}
                      rx="7"
                      ry="5"
                      fill={duration === 'whole' || duration === 'half' ? 'none' : 'gray'}
                      stroke="gray"
                      strokeWidth={duration === 'whole' || duration === 'half' ? "2" : "0"}
                      transform={`rotate(-20 ${hoveredPosition.x} ${hoveredPosition.y})`}
                    />
                  )}
                </g>
              );
            })()}

            {/* Next position indicator */}
            <line
              x1={nextX}
              y1="10"
              x2={nextX}
              y2="110"
              stroke="#4CAF50"
              strokeWidth="1"
              strokeDasharray="3,3"
              opacity="0.5"
            />
          </svg>
        )}
      </div>

      {/* Score summary - EXACT same as original */}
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

export default VexFlowInteractiveEditor;