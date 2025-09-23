import { PedalLetter } from '../pedals/pedalTypes';
import { PedalState, pedalAccidental } from '../pedals/pedalState';

const FLAT = '♭';
const SHARP = '♯';

export type HarpString = {
  letter: PedalLetter;
  octave: number;
};

/**
 * Format a harp note based on the pedal state
 * When pedal is flat, show flats (e.g., E♭4)
 * When pedal is sharp, show sharps (e.g., F♯4)
 * When pedal is natural, show natural (e.g., G4)
 */
export function formatHarpNote(str: HarpString, pedals: PedalState): string {
  const acc = pedalAccidental(str.letter, pedals);

  if (acc === -1) {
    return `${str.letter}${FLAT}${str.octave}`;
  }

  if (acc === +1) {
    return `${str.letter}${SHARP}${str.octave}`;
  }

  return `${str.letter}${str.octave}`;
}

/**
 * Get the semitone offset for a given pedal position
 * Used for frequency calculations in audio synthesis
 */
export function getSemitoneOffset(letter: PedalLetter, pedals: PedalState): number {
  return pedalAccidental(letter, pedals);
}