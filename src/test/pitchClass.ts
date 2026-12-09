const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Pitch class (0-11) of a note name such as "E♭", "F#" or "Bb". */
export function pitchClass(name: string): number {
  let pc = SEMITONE[name[0]]
  for (const ch of name.slice(1)) {
    if (ch === '♯' || ch === '#') pc += 1
    if (ch === '♭' || ch === 'b') pc -= 1
  }
  return (pc + 12) % 12
}
