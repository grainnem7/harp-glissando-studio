import { Letter, Setting, noteName, stringsFor } from '../theory/harp'

const SEMITONE: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const SHIFT: Record<string, number> = {
  '𝄪': 2, '##': 2, x: 2, '♯♯': 2, '𝄫': -2, bb: -2, '♭♭': -2,
  '♯': 1, '#': 1, sharp: 1, '♭': -1, b: -1, flat: -1, '♮': 0, natural: 0, '': 0
}
const SIGN: Record<number, string> = { 2: '𝄪', 1: '♯', 0: '', [-1]: '♭', [-2]: '𝄫' }
// A note name, with whatever sign follows it; an octave number or a hyphen after it is passed over
const PART = /([A-Ga-g])(𝄪|##|x|♯♯|𝄫|bb|♭♭|♯|#|♭|b|♮|-?sharp|-?flat|-?natural)?\d?-?/y

/**
 * Notes typed as names to pitch classes: "Eb F# G", "E♭, F♯, G", "E-flat",
 * "C sharp", "CEG", "C4-E4-G4", "Fx". Each is kept with the name it was given.
 * What cannot be read is handed back, to be said.
 */
export function readNotes(text: string): { notes: number[]; names: Map<number, string>; unread: string[] } {
  const names = new Map<number, string>()
  const unread: string[] = []
  /** The last note read, if it was a bare letter: a word after it ("sharp") belongs to it. */
  let bare: Letter | null = null
  /** Whether that bare letter's natural was already among the notes before it was read ("F F sharp" is two notes). */
  let had = false
  const put = (letter: Letter, shift: number) => names.set((SEMITONE[letter] + shift + 12) % 12, `${letter}${SIGN[shift]}`)

  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const word = token.toLowerCase()
    if (bare && (word === 'sharp' || word === 'flat' || word === 'natural')) {
      if (!had) names.delete(SEMITONE[bare])
      put(bare, SHIFT[word])
      bare = null
      continue
    }
    const found: Array<[Letter, number]> = []
    let end = 0
    while (end < token.length) {
      PART.lastIndex = end
      const match = PART.exec(token)
      if (!match) break
      found.push([match[1].toUpperCase() as Letter, SHIFT[(match[2] ?? '').replace('-', '')] ?? 0])
      end = PART.lastIndex
    }
    if (end < token.length || found.length === 0) {
      unread.push(token)
      bare = null
      continue
    }
    bare = found.length === 1 && /^[A-Ga-g]$/.test(token) ? found[0][0] : null
    had = bare !== null && names.has(SEMITONE[bare])
    found.forEach(([letter, shift]) => put(letter, shift))
  }
  return { notes: [...names.keys()].sort((a, b) => a - b), names, unread }
}

/** The twelve notes by their plainest names. */
const PLAINEST = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/** A note as the harp plays it in a setting: by the string that gives it, the plainest name first. */
export function onHarp(pc: number, setting: Setting): string {
  const letters = stringsFor(pc, setting)
  const plain = letters.find(letter => noteName(letter, setting[letter]) === PLAINEST[pc]) ?? letters.find(letter => setting[letter] === 'natural') ?? letters[0]
  return plain ? noteName(plain, setting[plain]) : PLAINEST[pc]
}

/** Notes asked for that the harp gives under another name in a setting: "C as B♯". */
export function respelt(notes: number[], names: Map<number, string>, setting: Setting): string[] {
  const asked = (pc: number) => names.get(pc) ?? PLAINEST[pc]
  return notes
    .filter(pc => stringsFor(pc, setting).length > 0 && !stringsFor(pc, setting).some(letter => noteName(letter, setting[letter]) === asked(pc)))
    .map(pc => `${asked(pc)} as ${onHarp(pc, setting)}`)
}
