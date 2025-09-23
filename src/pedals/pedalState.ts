import { PedalLetter, PedalPosition, PosToAcc } from './pedalTypes';

export type PedalState = Record<PedalLetter, PedalPosition>;

export const defaultPedals: PedalState = {
  C: 'natural',
  D: 'natural',
  E: 'natural',
  F: 'natural',
  G: 'natural',
  A: 'natural',
  B: 'natural'
};

export function pedalAccidental(letter: PedalLetter, state: PedalState): -1 | 0 | 1 {
  return PosToAcc[state[letter]];
}