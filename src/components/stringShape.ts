const NOTE_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }

/** Position of a string on a full concert harp: 0 for the lowest C (C1) up to 46 for the top G (G7). */
export function absoluteIndex(note: string, octave: number): number {
  return (octave - 1) * 7 + (NOTE_INDEX[note] ?? 0)
}

/**
 * How far a string's lower end is raised, as a percentage of the height of the
 * strings area. The tops of the strings are level (where the levers and tuning
 * pins sit) and the strings get shorter towards the treble from the bottom, as
 * they do where they meet the sloping soundboard of a real harp.
 *
 * Positions are absolute (C1 to G7), so a narrower range shows the matching
 * part of the slope.
 */
export function stringRise(note: string, octave: number): number {
  const t = Math.max(0, Math.min(1, absoluteIndex(note, octave) / 46))
  return 5 + 49 * Math.pow(t, 1.1)
}
