import { Foot, noteName } from '../theory/harp'
import { ScoreAnalysis } from './analyse'
import { LeverAnalysis } from './analyseLever'
import { leverChangeText } from './exportMusicXml'
import { ScorePart, barName, locate } from './types'

/**
 * The suggested pedalling, or the suggested lever changes, as a sheet to go
 * with a marked part that has none written in: one line for each change, in
 * the order they are made. A harpist who prefers to work the changes out can
 * then do so on a clean part, and still see what was suggested.
 */
export interface SheetRow {
  /** The bar as it is numbered in the part, and which time through it where it is repeated. */
  bar: string
  pass?: number
  beat: number
  /** Which foot moves the pedal. A lever is moved by the left hand, so a lever sheet gives none. */
  foot?: Foot
  /** What is moved, as it is written in a part: "F♯" for a pedal, "F♯4" for a lever. */
  change: string
  /**
   * Whether there is time for it, said only where there is not much: a figure
   * in seconds says no more to the player than the word does.
   */
  time: '' | 'hurried' | 'no time'
}

const placeOf = (part: ScorePart, position: number): Pick<SheetRow, 'bar' | 'pass' | 'beat'> => {
  const { bar, beat } = locate(part, position)
  const pass = part.bars[bar]?.pass
  return { bar: barName(part, bar), beat, ...(pass && pass > 1 ? { pass } : {}) }
}

/** Each pedal change of a checked part: the bar and beat it is wanted by, the foot, and the new position. */
export function pedallingSheet(part: ScorePart, analysis: ScoreAnalysis): SheetRow[] {
  return analysis.steps.slice(1)
    // What only does again what was done on an earlier time through a repeat is not listed twice
    .filter(step => !step.again)
    .flatMap(step => step.changes.map(change => ({
      ...placeOf(part, change.by),
      foot: change.foot,
      change: noteName(change.letter, change.to, true),
      time: change.verdict === 'too-fast' || change.crowded || change.duringGliss
        ? 'no time' as const
        : change.verdict === 'tight' || change.hurriedRun ? 'hurried' as const : '' as const
    })))
}

/** Each lever change of a checked part: where the hand can make it, and the string as it is to sound. */
export function leverSheet(part: ScorePart, analysis: LeverAnalysis): SheetRow[] {
  // Where the hand makes each, if there is a place; otherwise where it is wanted by
  const madeAt = (flip: { flipAt?: number; by: number }) => flip.flipAt ?? flip.by
  return analysis.steps.slice(1)
    .filter(step => !step.again)
    .flatMap(step => step.flips)
    // In the order the hand makes them, which is not always the order they are wanted in
    .sort((a, b) => madeAt(a) - madeAt(b))
    .map(flip => ({
      ...placeOf(part, madeAt(flip)),
      change: leverChangeText(flip.name),
      time: flip.verdict === 'too-fast' || flip.crowded
        ? 'no time' as const
        : flip.verdict === 'tight' || flip.handBusy ? 'hurried' as const : '' as const
    }))
}
