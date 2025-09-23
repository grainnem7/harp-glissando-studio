export type Accidental = -1 | 0 | 1; // flat, natural, sharp
export type PedalLetter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type PedalPosition = 'flat' | 'natural' | 'sharp';

export const PedalOrderLeft: PedalLetter[] = ['D', 'C', 'B'];   // left foot
export const PedalOrderRight: PedalLetter[] = ['E', 'F', 'G', 'A']; // right foot

export const PosToAcc: Record<PedalPosition, Accidental> = {
  flat: -1,
  natural: 0,
  sharp: 1
};

export const AccToPos: Record<Accidental, PedalPosition> = {
  [-1]: 'flat',
  [0]: 'natural',
  [1]: 'sharp'
};

export function nextPos(p: PedalPosition): PedalPosition {
  return p === 'flat' ? 'natural' : p === 'natural' ? 'sharp' : 'flat';
}

export function prevPos(p: PedalPosition): PedalPosition {
  return p === 'sharp' ? 'natural' : p === 'natural' ? 'flat' : 'sharp';
}