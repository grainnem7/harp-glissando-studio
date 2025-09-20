import React, { useState } from 'react';

interface Note {
  pitch: string;
  octave: string;
  duration: string;
  accidental: string;
  isRest: boolean;
  measureNumber?: number;
}

interface TimeSignatureChange {
  measureNumber: number;
  timeSignature: string;
  position: number; // X position on staff
}

const EnhancedScoreEditor: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [pitch, setPitch] = useState('C');
  const [octave, setOctave] = useState('4');
  const [duration, setDuration] = useState('quarter');
  const [accidental, setAccidental] = useState('none');
  const [initialTimeSignature, setInitialTimeSignature] = useState('4/4');
  const [currentTimeSignature, setCurrentTimeSignature] = useState('4/4');
  const [timeSignatureChanges, setTimeSignatureChanges] = useState<TimeSignatureChange[]>([]);
  const [nextMeasureTimeSignature, setNextMeasureTimeSignature] = useState('4/4');

  const addNote = () => {
    const measureInfo = getCurrentMeasureInfo();

    // Check if we're at the start of a new measure and have a different time signature
    if (measureInfo.beatsInCurrentMeasure === 0 && nextMeasureTimeSignature !== currentTimeSignature) {
      const newChange: TimeSignatureChange = {
        measureNumber: measureInfo.completeMeasures + 1,
        timeSignature: nextMeasureTimeSignature,
        position: 0 // Will be calculated in calculatePositionsAndBarLines
      };
      setTimeSignatureChanges([...timeSignatureChanges, newChange]);
      setCurrentTimeSignature(nextMeasureTimeSignature);
    }

    setNotes([...notes, {
      pitch,
      octave,
      duration,
      accidental,
      isRest: false,
      measureNumber: measureInfo.completeMeasures + 1
    }]);
  };

  const addRest = () => {
    const measureInfo = getCurrentMeasureInfo();

    // Check if we're at the start of a new measure and have a different time signature
    if (measureInfo.beatsInCurrentMeasure === 0 && nextMeasureTimeSignature !== currentTimeSignature) {
      const newChange: TimeSignatureChange = {
        measureNumber: measureInfo.completeMeasures + 1,
        timeSignature: nextMeasureTimeSignature,
        position: 0 // Will be calculated in calculatePositionsAndBarLines
      };
      setTimeSignatureChanges([...timeSignatureChanges, newChange]);
      setCurrentTimeSignature(nextMeasureTimeSignature);
    }

    setNotes([...notes, {
      pitch: 'rest',
      octave: '4',
      duration,
      accidental: 'none',
      isRest: true,
      measureNumber: measureInfo.completeMeasures + 1
    }]);
  };

  const removeLastNote = () => {
    setNotes(notes.slice(0, -1));
  };

  const clearAll = () => {
    setNotes([]);
    setTimeSignatureChanges([]);
    setCurrentTimeSignature(initialTimeSignature);
    setNextMeasureTimeSignature(initialTimeSignature);
  };

  // Get Y position for a note
  const getNoteY = (pitch: string, octave: string): number => {
    const pitchMap: {[key: string]: number} = {
      'C3': 210, 'D3': 200, 'E3': 190, 'F3': 180, 'G3': 170, 'A3': 160, 'B3': 150,
      'C4': 150, 'D4': 145, 'E4': 140, 'F4': 130, 'G4': 120, 'A4': 110, 'B4': 100,
      'C5': 90, 'D5': 80, 'E5': 70, 'F5': 60, 'G5': 50, 'A5': 40, 'B5': 30, 'C6': 20
    };
    return pitchMap[`${pitch}${octave}`] || 100;
  };

  // Get duration value in beats
  const getDurationValue = (duration: string): number => {
    const durationMap: {[key: string]: number} = {
      'whole': 4,
      'half': 2,
      'quarter': 1,
      'eighth': 0.5,
      'sixteenth': 0.25
    };
    return durationMap[duration] || 1;
  };

  // Get beats per measure based on time signature
  const getBeatsPerMeasure = (timeSig?: string): number => {
    const sig = timeSig || currentTimeSignature;
    const [numerator, denominator] = sig.split('/').map(Number);
    // For compound time signatures like 6/8, we count eighth notes
    if (denominator === 8 && numerator === 6) {
      return 3; // 6/8 has 3 beats (each beat is a dotted quarter)
    }
    // For simple time signatures, convert to quarter note beats
    return numerator * (4 / denominator);
  };

  // Get time signature for a specific measure
  const getTimeSignatureForMeasure = (measureNum: number): string => {
    // Check if there's a time signature change for this measure
    const change = timeSignatureChanges.find(c => c.measureNumber === measureNum);
    if (change) return change.timeSignature;

    // Check if there's a change before this measure
    const previousChanges = timeSignatureChanges.filter(c => c.measureNumber < measureNum);
    if (previousChanges.length > 0) {
      return previousChanges[previousChanges.length - 1].timeSignature;
    }

    // Otherwise use initial time signature
    return initialTimeSignature;
  };

  // Calculate X positions and bar lines
  const calculatePositionsAndBarLines = () => {
    let xPos = 200;
    const positions: number[] = [];
    const barLinePositions: number[] = [];
    const timeSigChangePositions: {x: number, sig: string}[] = [];
    let currentBeatCount = 0;
    let currentMeasure = 1;
    let currentTimeSig = initialTimeSignature;
    let beatsPerMeasure = getBeatsPerMeasure(currentTimeSig);

    notes.forEach((note, index) => {
      // Check for time signature change at this measure
      const change = timeSignatureChanges.find(c => c.measureNumber === currentMeasure);
      if (change && currentBeatCount === 0) {
        currentTimeSig = change.timeSignature;
        beatsPerMeasure = getBeatsPerMeasure(currentTimeSig);
        timeSigChangePositions.push({ x: xPos - 20, sig: currentTimeSig });
      }

      positions.push(xPos);

      const beatValue = getDurationValue(note.duration);
      currentBeatCount += beatValue;

      // Check if we've completed a measure
      if (currentBeatCount >= beatsPerMeasure) {
        const spacing = getDurationValue(note.duration) * 50 + 20;
        xPos += spacing;

        // Add bar line after this note
        barLinePositions.push(xPos - 10);

        // Move to next measure
        currentMeasure++;

        // Reset beat count for next measure
        currentBeatCount = currentBeatCount - beatsPerMeasure;

        // Add extra spacing after bar line
        xPos += 20;
      } else {
        const spacing = getDurationValue(note.duration) * 50 + 20;
        xPos += spacing;
      }
    });

    return { positions, barLinePositions, timeSigChangePositions };
  };

  const { positions: xPositions, barLinePositions, timeSigChangePositions } = calculatePositionsAndBarLines();

  // Calculate current measure info
  const getCurrentMeasureInfo = () => {
    let totalBeats = 0;
    let currentMeasure = 1;
    let beatsInCurrentMeasure = 0;
    let currentTimeSig = initialTimeSignature;
    let beatsPerMeasure = getBeatsPerMeasure(currentTimeSig);

    notes.forEach((note, index) => {
      // Check for time signature change at this measure
      const change = timeSignatureChanges.find(c => c.measureNumber === currentMeasure);
      if (change && beatsInCurrentMeasure === 0) {
        currentTimeSig = change.timeSignature;
        beatsPerMeasure = getBeatsPerMeasure(currentTimeSig);
      }

      const beatValue = getDurationValue(note.duration);
      beatsInCurrentMeasure += beatValue;
      totalBeats += beatValue;

      // Check if we've completed a measure
      if (beatsInCurrentMeasure >= beatsPerMeasure) {
        currentMeasure++;
        beatsInCurrentMeasure = beatsInCurrentMeasure - beatsPerMeasure;

        // Check for time signature change for the new measure
        const nextChange = timeSignatureChanges.find(c => c.measureNumber === currentMeasure);
        if (nextChange) {
          currentTimeSig = nextChange.timeSignature;
          beatsPerMeasure = getBeatsPerMeasure(currentTimeSig);
        }
      }
    });

    return {
      completeMeasures: currentMeasure - 1,
      beatsInCurrentMeasure,
      beatsPerMeasure,
      totalBeats
    };
  };

  const measureInfo = getCurrentMeasureInfo();

  return (
    <div style={{
      background: 'white',
      color: 'black',
      padding: '30px',
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1 style={{ color: 'black', fontSize: '28px', marginBottom: '30px' }}>
        🎼 Enhanced Score Editor
      </h1>

      {/* Controls */}
      <div style={{
        background: '#f0f0f0',
        padding: '20px',
        borderRadius: '10px',
        marginBottom: '30px'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>Note Input Controls</h3>

        <div style={{ display: 'flex', gap: '15px', marginBottom: '15px', flexWrap: 'wrap' }}>
          {/* Pitch selector */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
              Pitch:
            </label>
            <select
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              style={{
                padding: '8px 12px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                minWidth: '80px'
              }}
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

          {/* Octave selector */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
              Octave:
            </label>
            <select
              value={octave}
              onChange={(e) => setOctave(e.target.value)}
              style={{
                padding: '8px 12px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                minWidth: '80px'
              }}
            >
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5">5</option>
              <option value="6">6</option>
            </select>
          </div>

          {/* Duration selector */}
          <div>
            <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
              Duration:
            </label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              style={{
                padding: '8px 12px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                minWidth: '120px'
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
            <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
              Accidental:
            </label>
            <select
              value={accidental}
              onChange={(e) => setAccidental(e.target.value)}
              style={{
                padding: '8px 12px',
                fontSize: '16px',
                border: '2px solid #ccc',
                borderRadius: '5px',
                background: 'white',
                minWidth: '100px'
              }}
            >
              <option value="none">None</option>
              <option value="sharp">Sharp ♯</option>
              <option value="flat">Flat ♭</option>
              <option value="natural">Natural ♮</option>
            </select>
          </div>

          {/* Initial Time Signature (locked after first note) */}
          {notes.length === 0 ? (
            <div>
              <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
                Initial Time Sig:
              </label>
              <select
                value={initialTimeSignature}
                onChange={(e) => {
                  setInitialTimeSignature(e.target.value);
                  setCurrentTimeSignature(e.target.value);
                  setNextMeasureTimeSignature(e.target.value);
                }}
                style={{
                  padding: '8px 12px',
                  fontSize: '16px',
                  border: '2px solid #ccc',
                  borderRadius: '5px',
                  background: 'white',
                  minWidth: '80px'
                }}
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
                <option value="6/8">6/8</option>
                <option value="2/4">2/4</option>
              </select>
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
                Initial: {initialTimeSignature}
              </label>
              <div style={{
                padding: '8px 12px',
                fontSize: '14px',
                border: '2px solid #e0e0e0',
                borderRadius: '5px',
                background: '#f5f5f5',
                color: '#666',
                minWidth: '80px'
              }}>
                Locked
              </div>
            </div>
          )}

          {/* Next Measure Time Signature (only show if at measure boundary) */}
          {notes.length > 0 && measureInfo.beatsInCurrentMeasure === 0 && (
            <div>
              <label style={{ display: 'block', marginBottom: '5px', color: '#333', fontSize: '14px' }}>
                Next Measure:
              </label>
              <select
                value={nextMeasureTimeSignature}
                onChange={(e) => setNextMeasureTimeSignature(e.target.value)}
                style={{
                  padding: '8px 12px',
                  fontSize: '16px',
                  border: '2px solid #4CAF50',
                  borderRadius: '5px',
                  background: 'white',
                  minWidth: '80px'
                }}
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
                <option value="6/8">6/8</option>
                <option value="2/4">2/4</option>
                <option value="5/4">5/4</option>
                <option value="7/8">7/8</option>
              </select>
            </div>
          )}
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={addNote}
            style={{
              padding: '10px 20px',
              fontSize: '16px',
              background: '#007bff',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: '500'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#0056b3'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#007bff'}
          >
            Add Note
          </button>

          <button
            onClick={addRest}
            style={{
              padding: '10px 20px',
              fontSize: '16px',
              background: '#28a745',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: '500'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#218838'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#28a745'}
          >
            Add Rest
          </button>

          <button
            onClick={removeLastNote}
            style={{
              padding: '10px 20px',
              fontSize: '16px',
              background: '#ffc107',
              color: 'black',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: '500'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#e0a800'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#ffc107'}
          >
            Undo Last
          </button>

          <button
            onClick={clearAll}
            style={{
              padding: '10px 20px',
              fontSize: '16px',
              background: '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: '500'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#bd2130'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#dc3545'}
          >
            Clear All
          </button>

          <span style={{
            padding: '10px 20px',
            fontSize: '16px',
            background: '#6c757d',
            color: 'white',
            borderRadius: '5px',
            display: 'inline-flex',
            alignItems: 'center'
          }}>
            {notes.length} {notes.length === 1 ? 'element' : 'elements'}
          </span>

          <span style={{
            padding: '10px 20px',
            fontSize: '16px',
            background: measureInfo.beatsInCurrentMeasure === 0 ? '#28a745' : '#17a2b8',
            color: 'white',
            borderRadius: '5px',
            display: 'inline-flex',
            alignItems: 'center'
          }}>
            Measure {measureInfo.completeMeasures + 1} |
            Beat {measureInfo.beatsInCurrentMeasure}/{measureInfo.beatsPerMeasure}
          </span>
        </div>
      </div>

      {/* Musical Staff */}
      <div style={{
        background: 'white',
        border: '2px solid #ddd',
        borderRadius: '10px',
        padding: '20px',
        marginBottom: '30px',
        overflowX: 'auto'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>Musical Score</h3>

        <svg
          width={Math.max(800, xPositions[xPositions.length - 1] + 100 || 800)}
          height="250"
          viewBox={`0 0 ${Math.max(800, xPositions[xPositions.length - 1] + 100 || 800)} 250`}
          style={{ display: 'block' }}
        >
          {/* Background */}
          <rect x="0" y="0" width="100%" height="250" fill="white" />

          {/* Staff lines */}
          <g stroke="black" strokeWidth="1.5">
            <line x1="50" y1="60" x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="60" />
            <line x1="50" y1="80" x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="80" />
            <line x1="50" y1="100" x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="100" />
            <line x1="50" y1="120" x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="120" />
            <line x1="50" y1="140" x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="140" />
          </g>

          {/* Start bar line */}
          <line x1="50" y1="60" x2="50" y2="140" stroke="black" strokeWidth="2" />

          {/* Automatic bar lines based on time signature */}
          {barLinePositions.map((xPos, index) => (
            <g key={`barline-${index}`}>
              <line
                x1={xPos}
                y1="60"
                x2={xPos}
                y2="140"
                stroke="black"
                strokeWidth="1.5"
              />
              {/* Measure numbers */}
              <text
                x={xPos + 30}
                y="45"
                fontSize="12"
                fill="#666"
                textAnchor="middle"
              >
                {index + 2}
              </text>
            </g>
          ))}

          {/* End bar line (double bar) */}
          <line x1={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y1="60"
                x2={Math.max(750, xPositions[xPositions.length - 1] + 50 || 750)} y2="140"
                stroke="black" strokeWidth="2" />
          <line x1={Math.max(754, xPositions[xPositions.length - 1] + 54 || 754)} y1="60"
                x2={Math.max(754, xPositions[xPositions.length - 1] + 54 || 754)} y2="140"
                stroke="black" strokeWidth="3" />

          {/* Clef */}
          <text x="65" y="110" fontSize="50" fill="black">𝄞</text>

          {/* Initial Time Signature */}
          <text x="135" y="85" fontSize="24" fill="black" textAnchor="middle" fontWeight="bold">
            {initialTimeSignature.split('/')[0]}
          </text>
          <text x="135" y="125" fontSize="24" fill="black" textAnchor="middle" fontWeight="bold">
            {initialTimeSignature.split('/')[1]}
          </text>

          {/* Time Signature Changes */}
          {timeSigChangePositions.map((change, index) => (
            <g key={`timesig-${index}`}>
              <text x={change.x} y="85" fontSize="20" fill="black" textAnchor="middle" fontWeight="bold">
                {change.sig.split('/')[0]}
              </text>
              <text x={change.x} y="125" fontSize="20" fill="black" textAnchor="middle" fontWeight="bold">
                {change.sig.split('/')[1]}
              </text>
            </g>
          ))}

          {/* Measure 1 number */}
          <text x="200" y="45" fontSize="12" fill="#666" textAnchor="middle">
            1
          </text>

          {/* Notes and Rests */}
          {notes.map((note, index) => {
            const x = xPositions[index];

            if (note.isRest) {
              // Draw rest
              return (
                <g key={index}>
                  {note.duration === 'whole' && (
                    <rect x={x - 10} y={90} width="20" height="8" fill="black" />
                  )}
                  {note.duration === 'half' && (
                    <rect x={x - 10} y={100} width="20" height="8" fill="black" />
                  )}
                  {note.duration === 'quarter' && (
                    <path d={`M ${x - 5} 80 q 5 10 0 20 q -5 10 0 20 q 5 10 0 20`}
                          fill="none" stroke="black" strokeWidth="2" />
                  )}
                  {note.duration === 'eighth' && (
                    <g>
                      <circle cx={x} cy={90} r="4" fill="black" />
                      <path d={`M ${x + 4} 90 l 0 -20 q 0 10 10 5`}
                            fill="none" stroke="black" strokeWidth="2" />
                    </g>
                  )}
                  {note.duration === 'sixteenth' && (
                    <g>
                      <circle cx={x} cy={90} r="4" fill="black" />
                      <path d={`M ${x + 4} 90 l 0 -20 q 0 10 10 5 M ${x + 4} 80 q 0 10 10 5`}
                            fill="none" stroke="black" strokeWidth="2" />
                    </g>
                  )}
                  <text x={x} y={200} textAnchor="middle" fontSize="10" fill="#666">
                    Rest ({note.duration})
                  </text>
                </g>
              );
            }

            // Draw note
            const y = getNoteY(note.pitch, note.octave);
            const isHollow = note.duration === 'whole' || note.duration === 'half';
            const hasFlag = note.duration === 'eighth' || note.duration === 'sixteenth';
            const stemDirection = y > 100 ? 'up' : 'down';
            const stemY = stemDirection === 'up' ? y - 35 : y + 35;

            return (
              <g key={index}>
                {/* Leger lines if needed */}
                {note.pitch === 'C' && note.octave === '4' && (
                  <line x1={x - 15} y1={150} x2={x + 15} y2={150} stroke="black" strokeWidth="1.5" />
                )}
                {(y <= 50) && (
                  <line x1={x - 15} y1={40} x2={x + 15} y2={40} stroke="black" strokeWidth="1.5" />
                )}
                {(y <= 30) && (
                  <line x1={x - 15} y1={20} x2={x + 15} y2={20} stroke="black" strokeWidth="1.5" />
                )}

                {/* Accidental */}
                {note.accidental !== 'none' && (
                  <text x={x - 20} y={y + 5} fontSize="18" fill="black">
                    {note.accidental === 'sharp' && '♯'}
                    {note.accidental === 'flat' && '♭'}
                    {note.accidental === 'natural' && '♮'}
                  </text>
                )}

                {/* Note head */}
                <ellipse
                  cx={x}
                  cy={y}
                  rx="7"
                  ry="5"
                  fill={isHollow ? 'none' : 'black'}
                  stroke="black"
                  strokeWidth={isHollow ? "2" : "0"}
                  transform={`rotate(-20 ${x} ${y})`}
                />

                {/* Stem (not for whole notes) */}
                {note.duration !== 'whole' && (
                  <line
                    x1={stemDirection === 'up' ? x + 6 : x - 6}
                    y1={y}
                    x2={stemDirection === 'up' ? x + 6 : x - 6}
                    y2={stemY}
                    stroke="black"
                    strokeWidth="1.5"
                  />
                )}

                {/* Flags for eighth and sixteenth notes */}
                {note.duration === 'eighth' && (
                  <path
                    d={stemDirection === 'up'
                      ? `M ${x + 6} ${stemY} q 0 15 12 10`
                      : `M ${x - 6} ${stemY} q 0 -15 12 -10`
                    }
                    fill="none"
                    stroke="black"
                    strokeWidth="2"
                  />
                )}
                {note.duration === 'sixteenth' && (
                  <g>
                    <path
                      d={stemDirection === 'up'
                        ? `M ${x + 6} ${stemY} q 0 15 12 10`
                        : `M ${x - 6} ${stemY} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                    <path
                      d={stemDirection === 'up'
                        ? `M ${x + 6} ${stemY + 10} q 0 15 12 10`
                        : `M ${x - 6} ${stemY - 10} q 0 -15 12 -10`
                      }
                      fill="none"
                      stroke="black"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {/* Note label */}
                <text x={x} y={200} textAnchor="middle" fontSize="10" fill="#666">
                  {note.pitch}{note.octave}
                  {note.accidental !== 'none' && (
                    note.accidental === 'sharp' ? '♯' :
                    note.accidental === 'flat' ? '♭' : '♮'
                  )}
                </text>
                <text x={x} y={215} textAnchor="middle" fontSize="9" fill="#999">
                  {note.duration}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Note List */}
      <div style={{
        background: '#e8f4f8',
        border: '2px solid #bee5eb',
        borderRadius: '10px',
        padding: '20px'
      }}>
        <h3 style={{ color: 'black', marginBottom: '15px' }}>
          Score Summary
        </h3>
        {notes.length === 0 ? (
          <p style={{ color: '#666' }}>No notes added yet. Start composing!</p>
        ) : (
          <div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {notes.map((note, index) => (
                <span
                  key={index}
                  style={{
                    background: note.isRest ? '#f8d7da' : 'white',
                    padding: '6px 10px',
                    borderRadius: '5px',
                    border: '1px solid #ccc',
                    color: 'black',
                    fontSize: '14px'
                  }}
                >
                  {note.isRest ? (
                    `Rest (${note.duration})`
                  ) : (
                    <>
                      {note.pitch}{note.octave}
                      {note.accidental !== 'none' && (
                        <span style={{ color: '#dc3545' }}>
                          {note.accidental === 'sharp' ? '♯' :
                           note.accidental === 'flat' ? '♭' : '♮'}
                        </span>
                      )}
                      <span style={{ color: '#666', marginLeft: '4px' }}>
                        ({note.duration})
                      </span>
                    </>
                  )}
                </span>
              ))}
            </div>
            <div style={{ color: '#666', fontSize: '14px', marginTop: '15px' }}>
              <p style={{ margin: '5px 0' }}>
                <strong>Initial Time Signature:</strong> {initialTimeSignature} |
                <strong> Current:</strong> {currentTimeSignature} |
                <strong> Total Elements:</strong> {notes.length}
              </p>
              <p style={{ margin: '5px 0' }}>
                <strong>Measures:</strong> {measureInfo.completeMeasures} complete
                {measureInfo.beatsInCurrentMeasure > 0 && ` + ${measureInfo.beatsInCurrentMeasure}/${measureInfo.beatsPerMeasure} beats in measure ${measureInfo.completeMeasures + 1}`}
              </p>
              <p style={{ margin: '5px 0' }}>
                <strong>Total Beats:</strong> {measureInfo.totalBeats}
              </p>
              {timeSignatureChanges.length > 0 && (
                <p style={{ margin: '5px 0' }}>
                  <strong>Time Signature Changes:</strong> {timeSignatureChanges.map(c =>
                    `Measure ${c.measureNumber}: ${c.timeSignature}`
                  ).join(', ')}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EnhancedScoreEditor;