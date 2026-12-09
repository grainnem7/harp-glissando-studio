import { DEFAULT_TEMPO, ScoreBar, ScoreNote, ScorePart, TempoChange } from './types'

/**
 * Following repeat signs, endings and jumps, so that a part is checked in the
 * order it is played. What a harpist's feet have to do at the end of a repeat
 * depends on the bar the music goes back to, which may want the pedals
 * somewhere else entirely: read straight through, that is never seen.
 *
 * The usual conventions are followed. A repeated passage is played twice
 * unless the file says otherwise; an ending is played on the times through it
 * is numbered for; a repeat sign with no start sign goes back to the beginning,
 * or to the bar after the last repeat that finished; a repeat may lie inside
 * another; after a da capo or dal segno, repeats are not taken again and only
 * the last ending is played; "fine" and "to coda" count only after going back.
 */

/** Longest a part may become: a guard against signs that send the music round for ever. */
const LIMIT = 20000

/** A stretch of music that is played more than once: where it starts, and which time through this is. */
interface Passage {
  start: number
  pass: number
  /** True when it begins at a repeat sign; false for the one that runs from the beginning. */
  signed: boolean
}

/** The bars of the part in the order they are played, as indices, or null if the signs make no sense. */
export function playingOrder(bars: ScoreBar[]): number[] | null {
  const marksOf = (index: number) => bars[index]?.marks ?? {}

  // ---- First, on paper: where each ending bracket stops, and which repeat it
  // belongs to (the innermost one open where the bracket begins: -1 for the
  // passage that runs from the beginning)
  const lastBar = new Map<number[], number>()
  const ownerStart = new Map<number[], number>()
  const open: number[] = []
  bars.forEach((_, index) => {
    const { ending, repeatStart, repeatEnd } = marksOf(index)
    const first = ending && marksOf(index - 1).ending !== ending
    const last = ending && marksOf(index + 1).ending !== ending
    if (ending && first) ownerStart.set(ending, open.length > 0 ? open[open.length - 1] : -1)
    if (ending && last) lastBar.set(ending, index)
    if (repeatStart) open.push(index)
    const owner = ending ? ownerStart.get(ending) : undefined
    const innermost = open.length > 0 ? open[open.length - 1] : -1
    if (repeatEnd && !(ending && last && owner === innermost)) open.pop()
    // The last ending over, or all the endings passed, its repeat is closed
    if (ending && last && !marksOf(index + 1).ending && owner !== undefined && owner >= 0) {
      const at = open.lastIndexOf(owner)
      if (at >= 0) open.splice(at, 1)
    }
  })

  // ---- Then as it is played
  const order: number[] = []
  const whole: Passage = { start: 0, pass: 1, signed: false }
  let passages: Passage[] = [whole]
  let jumped = false // true once a da capo or dal segno has been taken
  let passing: Passage | null = null // whose endings are being passed over, for other times through

  /** The passage an ending bracket belongs to, if it is still being played. */
  const ownerOf = (bracket: number[]): Passage | undefined => {
    const start = ownerStart.get(bracket) ?? -1
    return start < 0 ? whole : passages.find(passage => passage.signed && passage.start === start)
  }
  /** A passage is finished: whatever follows is new. */
  const leave = (passage: Passage | undefined, next: number, within?: number[]) => {
    if (passage?.signed) passages = passages.filter(other => other !== passage)
    // With nothing else open, a later repeat sign without a start goes back to here
    const insideWhole = within !== undefined && ownerOf(within) === whole && passage !== whole
    if (passages.length === 1 && !insideWhole) {
      whole.start = next
      whole.pass = 1
    }
  }

  let i = 0
  while (i < bars.length) {
    if (order.length >= LIMIT) return null
    const marks = marksOf(i)

    if (!marks.ending && passing) {
      // Past the endings
      leave(passing, i)
      passing = null
    }
    if (marks.ending) {
      const owner = ownerOf(marks.ending)
      // Once its passage is finished, a bar under an ending is simply played
      const played = jumped ? !marksOf(lastBar.get(marks.ending) ?? i).repeatEnd : !owner || marks.ending.includes(owner.pass)
      if (!played) {
        passing = owner ?? null
        i++
        continue
      }
    }
    if (marks.repeatStart && !jumped) {
      const innermost = passages[passages.length - 1]
      if (!(innermost.signed && innermost.start === i)) passages.push({ start: i, pass: 1, signed: true })
    }

    order.push(i)

    if (jumped && marks.fine) break
    if (jumped && marks.tocoda) {
      const coda = bars.findIndex((bar, index) => index > i && bar.marks?.coda)
      if (coda < 0) return null
      i = coda
      whole.start = i
      whole.pass = 1
      continue
    }
    const endsBracket = marks.ending && lastBar.get(marks.ending) === i
    if (marks.repeatEnd && !jumped) {
      const passage = passages[passages.length - 1]
      // Under one of its own endings a passage always goes back: the ending is only played on its own times through
      const own = endsBracket && ownerOf(marks.ending!) === passage
      if (own || passage.pass < marks.repeatEnd) {
        passage.pass++
        passing = null
        i = passage.start
        continue
      }
      leave(passage, i + 1, marks.ending)
    } else if (endsBracket && !jumped) {
      // The last ending is over
      leave(ownerOf(marks.ending!), i + 1)
    }
    if ((marks.dacapo || marks.dalsegno) && !jumped) {
      let target = 0
      if (!marks.dacapo) {
        target = -1
        for (let back = i; back >= 0 && target < 0; back--) if (marksOf(back).segno) target = back
        if (target < 0) target = bars.findIndex(bar => bar.marks?.segno)
        if (target < 0) return null
      }
      jumped = true
      passages = [whole]
      passing = null
      whole.start = target
      whole.pass = 1
      i = target
      continue
    }
    i++
  }
  return order
}

/**
 * The part as it is played: every bar and note once for each time through.
 * A part with no repeats is returned as it is.
 */
export function followRepeats(part: ScorePart): ScorePart {
  if (!part.bars.some(bar => bar.marks)) return part
  const order = playingOrder(part.bars)
  if (!order) return { ...part, repeats: 'unclear' }
  // Signs that change nothing (a final "fine", a coda sign nothing jumps to)
  if (order.length === part.bars.length && order.every((bar, index) => bar === index)) return part

  const times = new Map<number, number>()
  for (const index of order) times.set(index, (times.get(index) ?? 0) + 1)

  const notesIn = new Map<number, ScoreNote[]>()
  for (const note of part.notes) notesIn.set(note.bar, [...(notesIn.get(note.bar) ?? []), note])

  /** The tempo written for a place in the file, whichever way the music arrives there. */
  const tempoAt = (position: number): number => {
    let bpm = part.tempos[0]?.bpm ?? DEFAULT_TEMPO
    for (const change of part.tempos) if (change.at <= position + 1e-6) bpm = change.bpm
    return bpm
  }

  const bars: ScoreBar[] = []
  const notes: ScoreNote[] = []
  const tempos: TempoChange[] = []
  const pushTempo = (at: number, bpm: number) => {
    if (tempos.length === 0 || tempos[tempos.length - 1].bpm !== bpm) tempos.push({ at, bpm })
  }
  const seen = new Map<number, number>()
  let start = 0
  for (const index of order) {
    const bar = part.bars[index]
    const shift = start - bar.start
    const pass = (seen.get(index) ?? 0) + 1
    seen.set(index, pass)

    bars.push({ ...bar, start, written: index, pass: (times.get(index) ?? 1) > 1 ? pass : undefined })
    for (const note of notesIn.get(index) ?? []) notes.push({ ...note, start: note.start + shift, bar: bars.length - 1 })
    pushTempo(start, tempoAt(bar.start))
    for (const change of part.tempos) {
      if (change.at > bar.start + 1e-6 && change.at < bar.start + bar.length - 1e-6) pushTempo(change.at + shift, change.bpm)
    }
    start += bar.length
  }

  return { ...part, bars, notes, tempos, repeats: 'followed', writtenBars: part.bars.length }
}
