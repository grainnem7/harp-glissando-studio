import { LeverHarpString } from '../types'
import { calculateLeverHarpPitch } from '../utils/musicTheory'
import { Accidental, LETTERS, Letter, Setting, noteName, settingsEqual } from './harp'
import { OpenTuning, availableKeys, keySignature } from './levers'

/**
 * A lever setting sorted out the way a musician thinks of it: the key the
 * harp is in, the notes whose levers are up to make it, and any single
 * strings set apart from it. The key is always a real one, with a key
 * signature a musician knows (flats and sharps in their order): the one that
 * leaves the fewest strings to be written out singly, unless the key has been
 * chosen, in which case it is that one for as long as the harp can be set to it.
 */

export const accidentalOf = (name: string): Accidental => (name.endsWith('b') ? 'flat' : name.endsWith('#') ? 'sharp' : 'natural')

export function leverPicture(strings: LeverHarpString[], chosen?: number) {
  const byLetter = new Map<Letter, LeverHarpString[]>()
  for (const string of strings) {
    const letter = string.baseNote[0] as Letter
    byLetter.set(letter, [...(byLetter.get(letter) ?? []), string])
  }
  const sounds = (string: LeverHarpString, up = string.leverEngaged): Accidental =>
    accidentalOf(calculateLeverHarpPitch({ ...string, leverEngaged: up }).note)

  // Every key this harp can be set to: each of its notes is what the string gives with the lever down or up
  const keys: Setting[] = []
  for (let fifths = -7; fifths <= 7; fifths++) {
    const key = keySignature(fifths)
    const within = LETTERS.every(letter => {
      const model = byLetter.get(letter)?.[0]
      return !model || sounds(model, false) === key[letter] || sounds(model, true) === key[letter]
    })
    if (within) keys.push(key)
  }

  let general: Setting
  /** True when `general` is a key with a key signature of its own; false only for a harp tuned to no major key. */
  let inKey = true
  const declared = typeof chosen === 'number' ? keys.find(key => settingsEqual(key, keySignature(chosen))) : undefined
  const apart = (key: Setting) => strings.filter(string => sounds(string) !== key[string.baseNote[0] as Letter]).length
  // A key chosen is kept, unless the levers have come to give another key exactly
  if (declared && !keys.some(key => apart(key) === 0)) {
    general = declared
  } else if (keys.length > 0) {
    // The key that leaves fewest strings to write singly; between equals, the one with fewest notes of mixed octaves
    const mixed = (key: Setting) => LETTERS.filter(letter => (byLetter.get(letter) ?? []).some(string => sounds(string) !== key[letter])).length
    general = keys.reduce((best, key) => {
      const [a, b] = [apart(key), apart(best)]
      return a < b || (a === b && mixed(key) < mixed(best)) ? key : best
    })
  } else {
    // No key fits the tuning at all: each note as most of its octaves have it, and no key signature to draw
    inKey = false
    general = {} as Setting
    for (const letter of LETTERS) {
      const list = byLetter.get(letter) ?? []
      const up = list.filter(s => s.leverEngaged).length * 2 > list.length
      general[letter] = list[0] ? sounds(list[0], up) : 'natural'
    }
  }

  /** Letters whose levers are up in this key. */
  const raised = LETTERS.filter(letter => {
    const model = byLetter.get(letter)?.[0]
    return Boolean(model) && sounds(model!, true) === general[letter] && sounds(model!, false) !== general[letter]
  })
  /** Strings set apart from the key. */
  const odd = strings
    .filter(string => sounds(string) !== general[string.baseNote[0] as Letter])
    .sort((a, b) => a.stringIndex - b.stringIndex)
  return { general, raised, odd, inKey }
}

/**
 * The single strings of a setting that differ from their other octaves, by what
 * they sound: "A♭3, B♮5". The sign is always given, a natural too: these are the
 * strings that depart from the key, so a bare letter would be read in the key.
 */
export function oddStrings(strings: LeverHarpString[], chosen?: number): string {
  return leverPicture(strings, chosen).odd
    .map(string => `${noteName(string.baseNote[0] as Letter, accidentalOf(calculateLeverHarpPitch(string).note), true)}${string.octave}`)
    .join(', ')
}

/**
 * Which levers are up, by string: a whole note where every octave agrees
 * ("every B"), a whole note less a string or two ("every B (not B2)"), and
 * single strings otherwise ("E3"). Strings run C D E F G A B upwards from C2.
 */
export function leversUp(levers: boolean[]): string[] {
  const up: string[] = []
  LETTERS.forEach((letter, index) => {
    const strings = levers.map((raised, string) => ({ raised, name: `${letter}${2 + Math.floor(string / 7)}`, string })).filter(({ string }) => string % 7 === index)
    const raised = strings.filter(string => string.raised)
    const down = strings.filter(string => !string.raised)
    if (raised.length === 0) return
    if (down.length === 0) up.push(`every ${letter}`)
    else if (raised.length >= 3 && down.length <= 2) up.push(`every ${letter} (not ${down.map(string => string.name).join(' or ')})`)
    else up.push(...raised.map(string => string.name))
  })
  return up
}

/**
 * A lever setting by name: the key it gives ("G major · E minor"), and any
 * single strings set apart from it ("but A♭3, B♭5").
 */
export function nameLeverSetting(strings: LeverHarpString[], tuning: OpenTuning, chosen?: number): string {
  const { general } = leverPicture(strings, chosen)
  const key = availableKeys(tuning).find(k => settingsEqual(k.setting, general))
  if (!key) {
    // No key to name it by: say which levers are up
    const up = leversUp([...strings].sort((a, b) => a.stringIndex - b.stringIndex).map(string => string.leverEngaged))
    return up.length === 0 ? 'Every lever down' : `Levers up: ${up.join(', ')}`
  }
  const apart = oddStrings(strings, chosen)
  const base = `${key.major} · ${key.minor}`
  return apart ? `${base}, but ${apart}` : base
}
