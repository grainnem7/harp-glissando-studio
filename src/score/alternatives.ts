import { Accidental, Foot, LETTERS, Letter, noteName, optionsFor } from '../theory/harp'
import { OpenTuning, leverAccidental } from '../theory/levers'
import { AnalysisOptions, Pin, PlannedChange, ScoreAnalysis, analysePart } from './analyse'
import { LeverAnalysis, LeverFlip, LeverOptions, analyseLeverPart } from './analyseLever'
import { leverChangeText } from './exportMusicXml'
import { ScorePart } from './types'

/**
 * Other ways of pedalling a passage. The check plans one pedalling; at each
 * change there is often another: a note taken on the neighbouring string
 * (A flat as G sharp), so that a different pedal moves, or none does there.
 * Each is tried by pinning that choice and planning the whole part again
 * round it, so what is shown is what the choice really costs.
 */

const EPS = 1e-6
/** How many other ways are tried for one change, at most: each is a fresh plan of the whole part. */
export const MOST_TRIED = 8
/** The strings below these have no pedals of their own in the plan (the lowest C and D of a concert harp). */
const LOWEST_PEDALLED = 27

export interface PedalWay {
  /**
   * What is moved for this passage, from where it begins up to the next change: for a pedal, which and by which
   * foot; for a lever (moved by the left hand), the string as it is to sound.
   */
  changes: Array<{ name: string; foot?: Foot; letter?: Letter; to?: Accidental }>
  /** Whether there is time for them, said in a word where there is not much. */
  time: '' | 'hurried' | 'no time'
  /** Over the whole part: pedal changes, those there is no time for, and those that are hurried. */
  total: { changes: number; noTime: number; hurried: number }
}

export interface PedalAlternative extends PedalWay {
  /** The choice that makes it: to be added to the options of the analysis. */
  pins: Pin[]
  /** The notes taken on another string than in the plan as it stands: "A♭ as G♯". */
  taken: string[]
}

const noTime = (change: PlannedChange) => change.verdict === 'too-fast' || change.crowded || Boolean(change.duringGliss)
const hurried = (change: PlannedChange) => !noTime(change) && (change.verdict === 'tight' || Boolean(change.hurriedRun))

/** A passage as one pedalling has it: the pedals moved from where it begins up to where the next begins, and what the whole part then costs. */
function wayOf(analysis: ScoreAnalysis, from: number, before: number): PedalWay {
  const here = analysis.changes.filter(change => change.by >= from - EPS && change.by < before - EPS)
  return {
    changes: here.map(change => ({ letter: change.letter, to: change.to, foot: change.foot, name: noteName(change.letter, change.to, true) })),
    time: here.some(noTime) ? 'no time' : here.some(hurried) ? 'hurried' : '',
    total: {
      changes: analysis.changes.length,
      noTime: analysis.changes.filter(noTime).length,
      hurried: analysis.changes.filter(hurried).length
    }
  }
}

/** Where a passage begins and ends: from the change in question up to the next. */
function passage(analysis: ScoreAnalysis, step: number) {
  return { from: analysis.steps[step].at, to: analysis.steps[step + 1]?.at ?? Infinity }
}

/** The passage a change leads into, as the plan stands. */
export function pedalWay(analysis: ScoreAnalysis, step: number): PedalWay {
  const { from, to } = passage(analysis, step)
  return wayOf(analysis, from, to)
}

/**
 * The other ways of pedalling the passage a change leads into, best first:
 * every choice of strings for its notes that differs from the plan as it
 * stands in one note or two, each with the whole part planned again round it.
 * `step` counts the settings of the analysis; the first, the opening setting, has no change to offer others for.
 */
export function pedalAlternatives(part: ScorePart, analysis: ScoreAnalysis, step: number, options: Partial<AnalysisOptions> = {}, limit = 4): PedalAlternative[] {
  if (step < 1 || step >= analysis.steps.length) return []
  const { from, to } = passage(analysis, step)

  // The notes of the passage, and the string the plan as it stands plays each on
  const playedOn = new Map<number, Letter>()
  part.notes.forEach((note, index) => {
    const string = analysis.strings[index]
    if (note.start < from - EPS || note.start >= to - EPS || !Number.isFinite(note.midi) || note.midi < LOWEST_PEDALLED || string === null || string === undefined) return
    if (!playedOn.has(note.midi % 12)) playedOn.set(note.midi % 12, LETTERS[string % 7])
  })
  const others = (pc: number) => optionsFor(pc).filter(option => option.letter !== playedOn.get(pc))
  const nameAs = (pc: number, letter: Letter) => {
    const option = optionsFor(pc).find(found => found.letter === letter)
    return option ? noteName(option.letter, option.accidental) : ''
  }

  // One note moved to its other string; then two, where the first move needs the second to make room
  const choices: Array<Array<[number, Letter]>> = []
  for (const pc of playedOn.keys()) {
    for (const option of others(pc)) {
      const inTheWay = [...playedOn].find(([otherPc, letter]) => otherPc !== pc && letter === option.letter)
      if (!inTheWay) {
        choices.push([[pc, option.letter]])
      } else {
        // The string wanted is playing another note of the passage: that note has to move too, if it can
        for (const second of others(inTheWay[0])) {
          if (second.letter !== option.letter && ![...playedOn].some(([otherPc, letter]) => otherPc !== pc && otherPc !== inTheWay[0] && letter === second.letter)) {
            choices.push([[pc, option.letter], [inTheWay[0], second.letter]])
          }
        }
      }
    }
  }

  const standing = wayOf(analysis, from, to)
  const sameAs = (way: PedalWay, other: PedalWay) =>
    way.changes.map(change => change.name).join() === other.changes.map(change => change.name).join() && way.total.changes === other.total.changes
  const found: PedalAlternative[] = []
  for (const choice of choices.slice(0, MOST_TRIED)) {
    const pins: Pin[] = choice.map(([pitchClass, letter]) => ({ from, to, pitchClass, letter }))
    const planned = analysePart(part, { ...options, pins: [...(options.pins ?? []), ...pins] })
    const way = wayOf(planned, from, to)
    // A choice the planner could not honour comes back as the plan that stands: not another way
    if (sameAs(way, standing) || found.some(other => sameAs(other, way))) continue
    found.push({ ...way, pins, taken: choice.map(([pc, letter]) => `${nameAs(pc, playedOn.get(pc)!)} as ${nameAs(pc, letter)}`) })
  }
  const weight = (way: PedalWay) => way.total.noTime * 1e6 + way.total.hurried * 1e3 + way.total.changes
  return found.sort((a, b) => weight(a) - weight(b)).slice(0, limit)
}

// ---- The same for a lever harp: a note taken on the neighbouring string, where the tuning lets that string sound it

const flipNoTime = (flip: LeverFlip) => flip.verdict === 'too-fast' || Boolean(flip.crowded)
const flipHurried = (flip: LeverFlip) => !flipNoTime(flip) && (flip.verdict === 'tight' || flip.handBusy)

function leverWayOf(analysis: LeverAnalysis, from: number, before: number): PedalWay {
  const here = analysis.flips.filter(flip => flip.by >= from - EPS && flip.by < before - EPS)
  return {
    changes: here.map(flip => ({ name: leverChangeText(flip.name) })),
    time: here.some(flipNoTime) ? 'no time' : here.some(flipHurried) ? 'hurried' : '',
    total: {
      changes: analysis.flips.length,
      noTime: analysis.flips.filter(flipNoTime).length,
      hurried: analysis.flips.filter(flipHurried).length
    }
  }
}

/** The passage a lever change leads into, as the plan stands. */
export function leverWay(analysis: LeverAnalysis, step: number): PedalWay {
  return leverWayOf(analysis, analysis.steps[step].at, analysis.steps[step + 1]?.at ?? Infinity)
}

/**
 * The other ways of setting the levers for the passage a change leads into, best first: each note of the
 * passage that a neighbouring string could also sound in this tuning, taken on that string, with the whole
 * part worked out again round it.
 */
export function leverAlternatives(part: ScorePart, open: OpenTuning, analysis: LeverAnalysis, step: number, options: Partial<LeverOptions> = {}, limit = 4): PedalAlternative[] {
  if (step < 1 || step >= analysis.steps.length) return []
  const from = analysis.steps[step].at
  const to = analysis.steps[step + 1]?.at ?? Infinity
  const playedOn = new Map<number, Letter>()
  part.notes.forEach((note, index) => {
    const string = analysis.strings[index]
    if (note.start < from - EPS || note.start >= to - EPS || !Number.isFinite(note.midi) || string === null || string === undefined) return
    if (!playedOn.has(note.midi % 12)) playedOn.set(note.midi % 12, LETTERS[string % 7])
  })
  // A string sounds the note it is tuned to, or with its lever up the semitone above: nothing else
  const canSound = (letter: Letter, accidental: Accidental) => leverAccidental(open, letter, false) === accidental || leverAccidental(open, letter, true) === accidental
  const nameAs = (pc: number, letter: Letter) => {
    const option = optionsFor(pc).find(found => found.letter === letter)
    return option ? noteName(option.letter, option.accidental) : ''
  }
  const choices: Array<[number, Letter]> = []
  for (const [pc, letter] of playedOn) {
    for (const option of optionsFor(pc)) {
      if (option.letter !== letter && canSound(option.letter, option.accidental)) choices.push([pc, option.letter])
    }
  }

  const standing = leverWayOf(analysis, from, to)
  const sameAs = (way: PedalWay, other: PedalWay) =>
    way.changes.map(change => change.name).join() === other.changes.map(change => change.name).join() && way.total.changes === other.total.changes
  const found: PedalAlternative[] = []
  for (const [pitchClass, letter] of choices.slice(0, MOST_TRIED)) {
    const pins: Pin[] = [{ from, to, pitchClass, letter }]
    const planned = analyseLeverPart(part, open, { ...options, pins: [...(options.pins ?? []), ...pins] })
    const way = leverWayOf(planned, from, to)
    if (sameAs(way, standing) || found.some(other => sameAs(other, way))) continue
    found.push({ ...way, pins, taken: [`${nameAs(pitchClass, playedOn.get(pitchClass)!)} as ${nameAs(pitchClass, letter)}`] })
  }
  const weight = (way: PedalWay) => way.total.noTime * 1e6 + way.total.hurried * 1e3 + way.total.changes
  return found.sort((a, b) => weight(a) - weight(b)).slice(0, limit)
}
