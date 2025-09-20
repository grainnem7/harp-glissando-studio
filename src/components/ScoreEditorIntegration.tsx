import React, { useState, useCallback } from 'react';
import ScoreEditor from './ScoreEditor';
import { MEIBuilder, createScale, createArpeggio } from '../utils/meiUtils';
import './ScoreEditorIntegration.css';

interface ScoreEditorIntegrationProps {
  pedalSettings?: { [key: string]: string };
}

const ScoreEditorIntegration: React.FC<ScoreEditorIntegrationProps> = ({ pedalSettings }) => {
  const [currentMEI, setCurrentMEI] = useState<string | undefined>();

  // Generate a C major scale
  const generateCMajorScale = useCallback(() => {
    const builder = new MEIBuilder();
    const scale = createScale('C', 4, 'major');

    builder
      .setTitle('C Major Scale')
      .setKeySignature('0')
      .setTimeSignature('4', '4');

    scale.forEach(note => builder.addNote(note));

    const mei = builder.build();
    setCurrentMEI(mei);
  }, []);

  // Generate a G major arpeggio
  const generateGMajorArpeggio = useCallback(() => {
    const builder = new MEIBuilder();
    const arpeggio = createArpeggio('G', 4, 'major');

    builder
      .setTitle('G Major Arpeggio')
      .setKeySignature('1s')
      .setTimeSignature('6', '8');

    arpeggio.forEach(note => builder.addNote(note));

    const mei = builder.build();
    setCurrentMEI(mei);
  }, []);

  // Generate a chromatic glissando (harp-specific)
  const generateChromaticGlissando = useCallback(() => {
    const builder = new MEIBuilder();

    builder
      .setTitle('Chromatic Glissando')
      .setKeySignature('0')
      .setTimeSignature('4', '4');

    // Add notes C4 to C6 chromatically with 32nd notes
    const pitches = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
    const accidentals = ['n', 's', 'n', 's', 'n', 'n', 's', 'n', 's', 'n', 's', 'n'];

    for (let octave = 4; octave <= 5; octave++) {
      pitches.forEach((pitch, i) => {
        if (octave === 5 && i > 0) return; // Stop after C5

        builder.addNote({
          pitch,
          octave,
          duration: '32',
          accidental: accidentals[i] as 'n' | 's' | 'f'
        });
      });
    }

    const mei = builder.build();
    setCurrentMEI(mei);
  }, []);

  // Generate a harp-specific pedal pattern
  const generateHarpPedalPattern = useCallback(() => {
    const builder = new MEIBuilder();

    builder
      .setTitle('Harp Pedal Exercise')
      .setKeySignature('2f') // B♭ major
      .setTimeSignature('3', '4');

    // Create a pattern that uses pedal changes
    // B♭ major: B♭, C, D, E♭, F, G, A
    const pattern = [
      { pitch: 'B', octave: 4, duration: '4', accidental: 'f' as const },
      { pitch: 'C', octave: 5, duration: '4' },
      { pitch: 'D', octave: 5, duration: '4' },
      { pitch: 'E', octave: 5, duration: '4', accidental: 'f' as const },
      { pitch: 'F', octave: 5, duration: '4' },
      { pitch: 'G', octave: 5, duration: '4' },
      { pitch: 'A', octave: 5, duration: '2' },
      { pitch: 'B', octave: 5, duration: '2', accidental: 'f' as const },
    ];

    pattern.forEach(note => builder.addNote(note));

    const mei = builder.build();
    setCurrentMEI(mei);
  }, []);

  return (
    <div className="score-editor-integration">
      <div className="template-buttons">
        <h3>Quick Templates</h3>
        <button onClick={generateCMajorScale}>C Major Scale</button>
        <button onClick={generateGMajorArpeggio}>G Major Arpeggio</button>
        <button onClick={generateChromaticGlissando}>Chromatic Glissando</button>
        <button onClick={generateHarpPedalPattern}>Harp Pedal Pattern</button>
        <button onClick={() => setCurrentMEI(undefined)}>Clear Template</button>
      </div>

      <ScoreEditor initialMEI={currentMEI} key={currentMEI} />
    </div>
  );
};

export default ScoreEditorIntegration;