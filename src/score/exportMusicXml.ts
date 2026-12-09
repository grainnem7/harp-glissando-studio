import { Accidental, LEFT_FOOT, Letter, PEDAL_ORDER, RIGHT_FOOT, Setting, noteName, settingToText } from '../theory/harp'
import { ChartStep, ScoreAnalysis } from './analyse'
import { LeverAnalysis } from './analyseLever'
import { ScorePart, describeRun, foldRepeatedSteps, inTime, locate, ordinal } from './types'

/**
 * Write the composer's file back out with what the analysis found: notes
 * respelled onto the strings that play them, the opening pedal setting as a
 * pedal diagram, and each pedal change written where it can be made.
 *
 * Conventions follow what harpists and engravers ask for: a change names only
 * the pedal's new position ("F♯"), right-foot pedals are written above
 * left-foot ones, and a full setting is given at the start and at rehearsal
 * marks. Sources disagree about whether markings belong above or below the
 * staves, so that is the composer's choice.
 *
 * A change is written where it can first be made, before a note or a rest,
 * but no more than a bar ahead of where it is needed. The pedals moved for one
 * place in the music are one marking, as a harpist reads them (both feet move
 * at once): it stands at the first note or rest once the last of their strings
 * is free. Levers are flipped one after another by one hand, so each is
 * written on its own, where the hand makes it. Changes that fall on one note
 * or rest are written there as one marking.
 *
 * Every marking written carries a name of its own in the file
 * (id="harp-lab-1", "harp-lab-2" and so on, in the order of the file), so that
 * a viewer can tell what was written here from the composer's own text.
 *
 * Where the part has repeats, a bar on paper is played more than once and the
 * pedals may not do the same each time. A change made every time through is
 * written plainly; one made only some times says which ("2nd time: F♮"). A
 * note is respelled only if it is played on the same string every time.
 */

export interface MarkingOptions {
  /**
   * Where markings go relative to the harp's staves: above them, below them,
   * or between the two (under the upper staff), where most harp parts have
   * their pedal changes. On a single staff, between is the same as below.
   */
  placement: 'above' | 'below' | 'between'
  /** Respell notes onto the strings that play them. */
  respell: boolean
  /**
   * Mark each pedal change, or each lever change. Without them the part carries the opening setting (and, for
   * pedals, the settings at rehearsal marks and glissandi) and the respelled notes only: for a harpist who
   * prefers to work out the changes, with what is suggested given on a separate sheet (see sheet.ts).
   */
  changes: boolean
  /** Repeat the full setting at every rehearsal mark. */
  atRehearsalMarks: boolean
  /** Give the full setting wherever a glissando begins: it sounds every string it crosses. */
  atGlissandi: boolean
  /**
   * How a full setting is written: as the pedal diagram (which not every
   * program reads from a file), as letters, or as both.
   */
  settingAs: 'diagram' | 'letters' | 'both'
}

export const DEFAULT_MARKING: MarkingOptions = {
  placement: 'between',
  respell: true,
  changes: true,
  atRehearsalMarks: true,
  atGlissandi: true,
  // Both, because not every program reads the diagram from a file (Dorico is reported not to)
  settingAs: 'both'
}

const STEP_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const ALTER: Record<Accidental, number> = { flat: -1, natural: 0, sharp: 1 }
const EPS = 1e-6

/** What every marking written here is called in the file, with a number after it. */
const ID = 'harp-lab-'

/**
 * One marking as it was written into the part, for whoever shows the part and
 * needs to know what each text is.
 */
export interface WrittenMarking {
  /** Ids of the <direction> elements that carry it (a setting written as diagram and as letters has two). */
  directions: string[]
  /**
   * 'setting': a full setting (at the opening, a rehearsal mark, a glissando).
   * 'change': pedals or levers to move here. 'heading': the lever harp's opening statement.
   */
  kind: 'setting' | 'change' | 'heading'
  /**
   * True for words written over a note to say which string to take for it on
   * each time through a repeat ("1st time play as D♯, 2nd time as written"):
   * listed as a change, but nothing is flipped by it.
   */
  playAs?: boolean
  /** What it says in words, as written in the file (without any "2nd time:" label). */
  text: string
  /** "2nd time:" and the like, when it applies to only some times through a repeat. */
  when?: string
  /** Where the note or rest it is written before falls in the part as it is played, in quarter notes. */
  at: number
  /** Pedal harp: every pedal once all that is marked up to and including this has been done; and the pedals this marking moves. */
  setting?: Setting
  changed?: Letter[]
  /** Lever harp: every lever (lowest string first) once all that is marked up to and including this has been done; and the strings this marking flips. */
  levers?: boolean[]
  flipped?: number[]
}

/** A new element in the same (usually empty) namespace as the score itself. */
const create = (doc: Document, name: string): Element => doc.createElementNS(doc.documentElement.namespaceURI, name)

const childOf = (el: Element, name: string): Element | null => {
  for (const node of Array.from(el.children)) if (node.tagName === name) return node
  return null
}

/** Elements that, by the MusicXML schema, come after <accidental> inside a <note>. */
const AFTER_ACCIDENTAL = ['time-modification', 'stem', 'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play', 'listen']

function respellNote(doc: Document, note: Element, midi: number, letter: Letter, accidental: Accidental) {
  const pitch = childOf(note, 'pitch')
  if (!pitch) return
  const alter = ALTER[accidental]
  const octave = Math.floor((midi - alter - STEP_SEMITONE[letter]) / 12) - 1

  const set = (name: string, value: string, before: Element | null) => {
    let el = childOf(pitch, name)
    if (!el) {
      el = create(doc, name)
      pitch.insertBefore(el, before)
    }
    el.textContent = value
    return el
  }
  set('step', letter, pitch.firstElementChild)
  const octaveEl = childOf(pitch, 'octave')
  if (alter === 0) childOf(pitch, 'alter')?.remove()
  else set('alter', String(alter), octaveEl)
  set('octave', String(octave), null)

  // Show the accidental, so the new spelling is unmistakable in the part
  let shown = childOf(note, 'accidental')
  if (!shown) {
    shown = create(doc, 'accidental')
    const next = Array.from(note.children).find(el => AFTER_ACCIDENTAL.includes(el.tagName)) ?? null
    note.insertBefore(shown, next)
  }
  shown.textContent = accidental
}

function direction(doc: Document, options: MarkingOptions, twoStaves: boolean, content: Element): Element {
  const el = create(doc, 'direction')
  // Between the staves is below the upper one
  el.setAttribute('placement', options.placement === 'above' ? 'above' : 'below')
  const type = create(doc, 'direction-type')
  type.appendChild(content)
  el.appendChild(type)
  if (twoStaves) {
    const staff = create(doc, 'staff')
    staff.textContent = options.placement === 'below' ? '2' : '1'
    el.appendChild(staff)
  }
  return el
}

/** The standard pedal diagram, which notation programs draw from this element. */
function pedalDiagram(doc: Document, setting: Setting): Element {
  const diagram = create(doc, 'harp-pedals')
  for (const letter of PEDAL_ORDER) {
    const tuning = create(doc, 'pedal-tuning')
    const step = create(doc, 'pedal-step')
    step.textContent = letter
    const alter = create(doc, 'pedal-alter')
    alter.textContent = String(ALTER[setting[letter]])
    tuning.append(step, alter)
    diagram.appendChild(tuning)
  }
  return diagram
}

/** A full setting in letters, on two lines: right-foot pedals above left-foot ones. */
export function settingLetters(setting: Setting): string {
  const side = (letters: Letter[]) => letters.map(letter => noteName(letter, setting[letter], true)).join(' ')
  return `${side(RIGHT_FOOT)}
${side(LEFT_FOOT)}`
}

/** The new positions in a pedal change, for each foot: right, then left. */
function changeRows(step: ChartStep): [string, string] {
  const side = (letters: Letter[]) =>
    step.changes.filter(change => letters.includes(change.letter)).map(change => noteName(change.letter, change.to, true)).join(' ')
  return [side(RIGHT_FOOT), side(LEFT_FOOT)]
}

/** Pedal changes as harpists write them: only the new positions, right foot above left. */
export function changeText(step: ChartStep): string {
  return changeRows(step).filter(Boolean).join('\n')
}

/** A change to be written into the part. */
interface Marking {
  /** When the new position is needed. */
  at: number
  /** When its string was last played: the change cannot be made, or written, before then. */
  released: number
  /** When the hand makes the change, where the analysis has worked that out (on a lever harp). */
  madeAt?: number
  /** True for a pedal change, which is written under the very note it is for and nowhere earlier. */
  underNote?: boolean
  text: string
  /** For a pedal, the same text by foot (right, left), so that changes written on one note keep each foot on its own line. */
  rows?: [string, string]
  /** The pedals it moves, or the string whose lever it flips (0 for the lowest). */
  letters?: Letter[]
  string?: number
}

/** A note or rest of the part as it stands in the file, and when it starts: in quarter notes from the barline of its bar. */
interface Start {
  offset: number
  el: Element
}

/** A note or rest of the file to write before, and where it falls in the part as it is played. */
interface Place {
  el: Element
  at: number
}

/** A number written in the file, or 0 where there is none to be read. */
const amount = (el: Element | null): number => {
  const text = el?.textContent?.trim() ?? ''
  const value = Number(text)
  return text !== '' && Number.isFinite(value) ? value : 0
}

/**
 * Every note and rest of a part that starts at a moment of its own, bar by bar
 * as written, in the order of the file. The later notes of a chord are left
 * out: nothing may be written between them and the first. Time is counted the
 * way the part itself is read (divisions, going back for a second voice or
 * staff, grace notes that take no time), so that it agrees with the notes.
 */
function startsOnPaper(partEl: Element): Start[][] {
  const bars: Start[][] = []
  let divisions = 1
  for (const measure of Array.from(partEl.children)) {
    if (measure.tagName !== 'measure') continue
    const starts: Start[] = []
    let cursor = 0
    for (const el of Array.from(measure.children)) {
      if (el.tagName === 'attributes') {
        const div = childOf(el, 'divisions')
        if (div) divisions = amount(div) || divisions
      } else if (el.tagName === 'backup') {
        cursor -= amount(childOf(el, 'duration')) / divisions
      } else if (el.tagName === 'forward') {
        cursor += amount(childOf(el, 'duration')) / divisions
      } else if (el.tagName === 'note' && !childOf(el, 'chord')) {
        starts.push({ offset: cursor, el })
        if (!childOf(el, 'grace')) cursor += amount(childOf(el, 'duration')) / divisions
      }
    }
    bars.push(starts)
  }
  return bars
}

/** The composer's file opened for marking, with the means of writing into one part of it. */
function openForMarking(xml: string, part: ScorePart, options: MarkingOptions) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const partEl = Array.from(doc.documentElement.children).filter(el => el.tagName === 'part')[part.index]
  if (!partEl) throw new Error('The part could not be found in the file.')

  // Pitched notes in file order, matching ScoreNote.source
  const noteEls = Array.from(partEl.getElementsByTagName('note')).filter(el => childOf(el, 'pitch'))
  const onPaper = startsOnPaper(partEl)

  /**
   * The first note or rest that starts between two positions of the part as it
   * is played (or anywhere after the first, if no second is given). Of several
   * that start together, the one that comes first in the file.
   */
  const firstWithin = (from: number, to = Infinity): Place | null => {
    let found: Place | null = null
    for (let bar = locate(part, Math.max(from, 0)).bar; bar < part.bars.length && !found; bar++) {
      const { start, written: paper } = part.bars[bar]
      if (start > to + EPS) break
      for (const { offset, el } of onPaper[paper ?? bar] ?? []) {
        const at = start + offset
        if (at >= from - EPS && at <= to + EPS && (!found || at < found.at - EPS)) found = { el, at }
      }
    }
    return found
  }

  /** The last note or rest that starts between two positions; of several that start together, the first in the file. */
  const lastWithin = (from: number, to: number): Place | null => {
    let found: Place | null = null
    for (let bar = locate(part, Math.max(to, 0)).bar; bar >= 0 && !found; bar--) {
      const { start, length, written: paper } = part.bars[bar]
      if (start + length < from - EPS) break
      for (const { offset, el } of onPaper[paper ?? bar] ?? []) {
        const at = start + offset
        if (at >= from - EPS && at <= to + EPS && (!found || at > found.at + EPS)) found = { el, at }
      }
    }
    return found
  }

  /** How many times the bar at a position is played, and which of those times this is. */
  const passAt = (position: number): { pass: number; of: number } => {
    const bar = part.bars[locate(part, position).bar]
    if (!bar?.pass) return { pass: 1, of: 1 }
    return { pass: bar.pass, of: part.bars.filter(other => other.written === bar.written).length }
  }

  // Everything written here: the markings themselves, and what each one is
  const ours = new Set<Element>()
  const written: Array<Omit<WrittenMarking, 'directions'> & { els: Element[] }> = []
  const record = (marking: Omit<WrittenMarking, 'directions'> & { els: Element[] }) => written.push(marking)

  /** Write a marking before a note or rest. A marking takes no time, so the music after it is not moved. */
  const put = (target: Element, content: Element, heading = false): Element => {
    // A heading stands over the music, clear of the changes written under it
    const el = direction(doc, heading ? { ...options, placement: 'above' } : options, part.twoStaves, content)
    target.parentNode?.insertBefore(el, target)
    ours.add(el)
    return el
  }

  /** Write words before the first note or rest at a position. */
  const wordsAt = new Map<Element, { words: Element; el: Element }>()
  const writeWords = (position: number, text: string, heading = false): Place | null => {
    const target = firstWithin(position)
    if (!target) return null
    const words = create(doc, 'words')
    words.textContent = text
    const el = put(target.el, words, heading)
    if (!heading) wordsAt.set(target.el, { words, el })
    return { el, at: target.at }
  }

  /** When the lower staff, whose hand flips the levers, plucks a note: in order. */
  const lowerStaff = part.notes.filter(note => note.staff === 2).map(note => note.start).sort((a, b) => a - b)
  const plucksAt = (position: number): boolean => {
    let low = 0
    let high = lowerStaff.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (lowerStaff[middle] < position - EPS) low = middle + 1
      else high = middle
    }
    return low < lowerStaff.length && lowerStaff[low] <= position + EPS
  }

  /**
   * The note or rest before which a change is written. Pedal changes go at
   * the first once their strings are free, at most a bar ahead of where they
   * are needed. A lever flip goes where the hand makes it, if that is known: at
   * the note or rest during which it is begun, so that several levers flipped
   * in one long rest are all written at that rest. Where that is the very note
   * the hand plucks before going to the lever, the marking moves on to the
   * next thing that starts before the hand plays again (the rest after the
   * note, as a rule). Failing all that, a flip is written at the first thing
   * to start once its string is free.
   */
  const placeOf = (change: Marking): Place | null => {
    // A pedal change stands under the note that needs it. Written any earlier it could stand under a
    // note that still wants the pedal where it was, which no harpist could make sense of.
    if (change.underNote) return firstWithin(change.at)
    const free = change.released + EPS * 2
    if (change.madeAt !== undefined) {
      const begun = lastWithin(free, Math.min(change.madeAt, change.at))
      const next = begun && plucksAt(begun.at) ? firstWithin(begun.at + EPS * 2, change.at - EPS * 2) : null
      if (next && !plucksAt(next.at)) return next
      return begun ?? firstWithin(free, change.at) ?? firstWithin(change.at)
    }
    const earliest = part.bars[Math.max(0, locate(part, change.at).bar - 1)]?.start ?? 0
    return firstWithin(Math.min(Math.max(earliest, free), change.at), change.at) ?? firstWithin(change.at)
  }

  /**
   * Write each change at its place. Changes that fall on one note or rest are
   * one marking: pedals with the right foot above the left, levers side by
   * side. A change made on only some times through a repeat says which.
   * `describe` says how the harp stands once a marking has been carried out.
   */
  const writeChanges = (changes: Marking[], describe: (at: number, made: Marking[]) => Partial<WrittenMarking>) => {
    type Written = { passes: number[]; of: number; at: number; made: Marking[] }
    const markings = new Map<Element, Map<string, Written>>()
    for (const change of changes) {
      const place = placeOf(change)
      if (!place) continue
      const { pass, of } = passAt(place.at)
      const texts = markings.get(place.el) ?? new Map<string, Written>()
      const entry: Written = texts.get(change.text) ?? { passes: [], of, at: place.at, made: [] }
      if (!entry.passes.includes(pass)) entry.passes.push(pass)
      entry.at = Math.min(entry.at, place.at)
      entry.made.push(change)
      texts.set(change.text, entry)
      markings.set(place.el, texts)
    }
    for (const [target, texts] of markings) {
      // Gather what is written here by the times through it applies to
      const together = new Map<string, { when: string; at: number; made: Marking[] }>()
      for (const { passes, of, at, made } of texts.values()) {
        const when = passes.length < of ? `${passes.map(ordinal).join(' & ')} time:` : ''
        const group = together.get(when) ?? { when, at, made: [] }
        group.at = Math.min(group.at, at)
        // A change made on several times through is written once
        group.made.push(made[0])
        together.set(when, group)
      }
      for (const { when, at, made } of together.values()) {
        // Pedal changes that fall on one note are one marking: right foot above left, as ever
        const feet = [0, 1].map(foot => made.map(change => change.rows?.[foot] ?? '').filter(Boolean).join(' ')).filter(Boolean)
        const lines = made.filter(change => !change.rows).map(change => change.text)
        const text = [...feet, ...(lines.length > 0 ? [lines.join(' ')] : [])].join('\n')
        const line = when ? `${when}${text.includes('\n') ? '\n' : ' '}${text}` : text
        // Two texts on one note are set side by side or run together by most programs: this goes
        // under what is already written there, after a blank line that keeps the two apart
        const already = wordsAt.get(target)
        let el = already?.el
        if (already) {
          already.words.textContent = `${already.words.textContent}\n\n${line}`
        } else {
          const words = create(doc, 'words')
          words.textContent = line
          el = put(target, words)
        }
        record({ els: [el!], kind: 'change', text, ...(when ? { when } : {}), at, ...describe(at, made) })
      }
    }
  }

  /**
   * The file as text, and what was written into it. Each marking is given its
   * name here, numbered in the order of the file.
   */
  const finish = (): { xml: string; markings: WrittenMarking[] } => {
    // A copy marked before still carries the names given then. In this part they
    // are the composer's text now; in another part they are kept, and not used again
    const taken = new Set<string>()
    const inPart = Array.from(partEl.getElementsByTagName('direction'))
    const here = new Set(inPart)
    for (const el of Array.from(doc.getElementsByTagName('direction'))) {
      const id = el.getAttribute('id') ?? ''
      if (!id.startsWith(ID)) continue
      if (here.has(el)) el.removeAttribute('id')
      else taken.add(id)
    }
    const order = new Map<Element, number>()
    let number = 0
    for (const el of inPart) {
      if (!ours.has(el)) continue
      do number++
      while (taken.has(`${ID}${number}`))
      el.setAttribute('id', `${ID}${number}`)
      order.set(el, number)
    }
    // In the order they are met as the part is played; of two at one place, the one that stands first in the file
    const markings = written
      .map((marking, index) => ({ marking, index }))
      .sort((a, b) => a.marking.at - b.marking.at || order.get(a.marking.els[0])! - order.get(b.marking.els[0])! || a.index - b.index)
      .map(({ marking: { els, ...marking } }) => ({ directions: els.map(el => `${ID}${order.get(el)}`), ...marking }))
    const text = new XMLSerializer().serializeToString(doc)
    return { xml: text.startsWith('<?xml') ? text : `<?xml version="1.0" encoding="UTF-8"?>\n${text}`, markings }
  }

  return { doc, noteEls, firstWithin, put, writeWords, writeChanges, placeOf, record, finish }
}

/**
 * The composer's file with the pedalling written in, and a list of what was
 * written: for whoever shows the part and wants to know what each marking is.
 */
export function markedPart(
  xml: string,
  part: ScorePart,
  analysis: ScoreAnalysis,
  custom: Partial<MarkingOptions> = {}
): { xml: string; markings: WrittenMarking[] } {
  const options = { ...DEFAULT_MARKING, ...custom }
  const { doc, noteEls, firstWithin, put, writeWords, writeChanges, record, finish } = openForMarking(xml, part, options)

  if (options.respell) {
    // A note on paper may be played several times: gather what each time asks for
    const asked = new Map<number, Set<string>>()
    const respelled = new Map(analysis.respellings.map(respelling => [respelling.note, respelling]))
    part.notes.forEach((note, index) => {
      if (!note.source?.length) return
      const respelling = respelled.get(index)
      const wanted = asked.get(note.source[0]) ?? new Set<string>()
      wanted.add(respelling ? `${respelling.letter}${respelling.accidental}` : '')
      asked.set(note.source[0], wanted)
    })
    for (const respelling of analysis.respellings) {
      const note = part.notes[respelling.note]
      if (!note?.source?.length || asked.get(note.source[0])!.size > 1) continue
      for (const index of note.source) {
        if (noteEls[index]) respellNote(doc, noteEls[index], note.midi, respelling.letter, respelling.accidental)
      }
    }
  }

  // Each pedal change is written under the note it is for: the first note that needs the new
  // position. Pedals wanted by the same note are one marking, right foot above left.
  const [opening, ...later] = analysis.steps
  const markings: Marking[] = later.flatMap(step => step.changes.map(change => {
    const name = noteName(change.letter, change.to, true)
    return {
      at: change.by,
      released: change.after ?? -Infinity,
      underNote: true,
      text: name,
      rows: (RIGHT_FOOT.includes(change.letter) ? [name, ''] : ['', name]) as [string, string],
      letters: [change.letter]
    }
  }))

  // The setting at a position: what the pedals are once every change wanted up to there has been made
  const settingAt = (position: number): Setting | null => {
    if (!opening) return null
    const setting = { ...opening.setting }
    for (const step of later) {
      for (const change of step.changes) if (change.by <= position + EPS) setting[change.letter] = change.to
    }
    return setting
  }

  /** Write a full setting before the first note or rest at a position, once. */
  const settingsWritten = new Set<Element>()
  const writeSetting = (position: number, setting: Setting) => {
    const target = firstWithin(position)
    if (!target || settingsWritten.has(target.el)) return
    settingsWritten.add(target.el)
    const els: Element[] = []
    if (options.settingAs !== 'letters') els.push(put(target.el, pedalDiagram(doc, setting)))
    const letters = options.settingAs !== 'diagram' ? writeWords(position, settingLetters(setting)) : null
    if (letters) els.push(letters.el)
    record({ els, kind: 'setting', text: settingLetters(setting), at: target.at, setting: { ...setting }, changed: [] })
  }

  // The opening setting
  if (opening) writeSetting(opening.at, opening.setting)

  /** Write the setting at a place, unless a repeat brings the music there with the pedals set differently. */
  const writeSettingAt = (position: number) => {
    const setting = settingAt(position)
    const bar = part.bars[locate(part, position).bar]
    if (!setting || !bar || (bar.pass ?? 1) > 1) return
    const offset = position - bar.start
    const others = bar.pass ? part.bars.filter(other => other.written === bar.written) : [bar]
    if (others.every(other => settingToText(settingAt(other.start + offset) ?? setting) === settingToText(setting))) writeSetting(position, setting)
  }

  if (options.atRehearsalMarks) {
    for (const bar of part.bars) {
      if (bar.rehearsal && bar.start > (opening?.at ?? 0) + EPS) writeSettingAt(bar.start)
    }
  }

  if (options.atGlissandi) {
    for (const note of part.notes) {
      if (note.gliss === 'start' && note.start > (opening?.at ?? 0) + EPS) writeSettingAt(note.start)
    }
  }

  if (options.changes) {
    writeChanges(markings, (at, made) => ({
      setting: settingAt(at) ?? undefined,
      changed: PEDAL_ORDER.filter(letter => made.some(change => change.letters?.includes(letter)))
    }))
  }

  return finish()
}

/** The composer's file with the pedalling written in. */
export function markedMusicXml(xml: string, part: ScorePart, analysis: ScoreAnalysis, custom: Partial<MarkingOptions> = {}): string {
  return markedPart(xml, part, analysis, custom).xml
}

/** A lever change as it is written in a part: the string by name and octave, as it is to sound ("F♯4"). */
export const leverChangeText = (name: string): string => {
  const [string, becomes] = name.split(' to ')
  return `${becomes}${string.slice(1)}`
}

/**
 * The composer's file with the lever changes written in, and a list of what
 * was written: how the harp is tuned and which levers start up, then each
 * change where the hand can make it. Each lever moves one string only, so
 * every change names its octave.
 */
export function markedLeverPart(
  xml: string,
  part: ScorePart,
  analysis: LeverAnalysis,
  opening: string,
  custom: Partial<MarkingOptions> = {}
): { xml: string; markings: WrittenMarking[] } {
  const options = { ...DEFAULT_MARKING, ...custom }
  const { doc, noteEls, put, writeWords, writeChanges, placeOf, record, finish } = openForMarking(xml, part, options)
  if (options.respell) {
    // The lever markings are for the strings actually played, so the notes must name those strings.
    // (A note played on one string one time through a repeat and on another the next stays as written.)
    for (const respelling of analysis.respellings) {
      if (respelling.someTimes) continue
      const note = part.notes[respelling.note]
      for (const index of note?.source ?? []) {
        if (noteEls[index]) respellNote(doc, noteEls[index], note.midi, respelling.letter, respelling.accidental)
      }
    }
  }
  const [first, ...later] = analysis.steps
  // Each flip is a marking of its own, written where the hand makes it
  const flips = later.flatMap(step => step.flips)
  const markings: Marking[] = flips.map(flip => ({
    at: flip.by,
    released: flip.after,
    madeAt: flip.flipAt,
    text: leverChangeText(flip.name),
    string: flip.string
  }))
  // How the levers stand at a position, once every flip marked up to there has been made
  const markedAt = markings.map(marking => Math.min(placeOf(marking)?.at ?? marking.at, marking.at))
  const leversAt = (position: number): boolean[] => {
    const levers = [...(first?.levers ?? [])]
    flips.forEach((flip, index) => {
      if (markedAt[index] <= position + EPS) levers[flip.string] = flip.up
    })
    return levers
  }

  // How the harp is tuned and set is said once, over the first bar, as a harpist expects to find it
  const heading = first ? writeWords(first.at, opening, true) : null
  if (first && heading) record({ els: [heading.el], kind: 'heading', text: opening, at: heading.at, levers: [...first.levers], flipped: [] })
  if (options.changes) {
    writeChanges(markings, (at, made) => ({
      levers: leversAt(at),
      flipped: [...new Set(made.map(change => change.string!))].sort((a, b) => a - b)
    }))
  }

  // A note that goes on a different string each time through a repeat cannot be respelled:
  // which string to take each time is written over the note itself, on its own staff
  for (const { at, note, text } of analysis.byTime ?? []) {
    const played = part.notes[note]
    let target: Element | null = noteEls[played?.source?.[0] ?? -1] ?? null
    // (Before the first note of its chord: nothing may stand between the notes of one)
    while (target && childOf(target, 'chord')) target = target.previousElementSibling
    if (!target) continue
    const words = create(doc, 'words')
    words.textContent = text
    const el = put(target, words, true)
    const staff = childOf(el, 'staff')
    if (staff && played.staff) staff.textContent = String(played.staff)
    record({ els: [el], kind: 'change', playAs: true, text, at, levers: leversAt(at), flipped: [] })
  }
  return finish()
}

/** The composer's file with the lever changes written in. */
export function markedLeverMusicXml(
  xml: string,
  part: ScorePart,
  analysis: LeverAnalysis,
  opening: string,
  custom: Partial<MarkingOptions> = {}
): string {
  return markedLeverPart(xml, part, analysis, opening, custom).xml
}

/** The analysis as plain text, to keep with the score or send to a harpist. */
export function reportText(title: string, part: ScorePart, analysis: ScoreAnalysis): string {
  const lines: string[] = [`${title || 'Untitled'}: ${part.name}, checked for pedal harp`, '']
  const [opening, ...steps] = analysis.steps
  const setting = (s: Setting) =>
    `${LEFT_FOOT.map(l => noteName(l, s[l], true)).join(' ')} | ${RIGHT_FOOT.map(l => noteName(l, s[l], true)).join(' ')}`

  if (analysis.issues.length === 0) lines.push('Nothing a harpist would object to was found.')
  for (const issue of analysis.issues) {
    const places = issue.places.slice(0, 8).map(place => place.where).join('; ')
    const more = issue.places.length > 8 ? ` (and ${issue.places.length - 8} more)` : ''
    lines.push(`[${issue.severity}] ${places}${more}: ${issue.message}`)
  }

  lines.push('', 'Pedals')
  if (opening) lines.push(`Start: ${setting(opening.setting)}`)
  for (const row of foldRepeatedSteps(steps)) {
    if (Array.isArray(row)) {
      lines.push(`${describeRun(row)}: as before`)
      continue
    }
    const timings = row.changes
      .map(change => `${noteName(change.letter, change.to, true)}${change.seconds === null ? '' : ` (${inTime(change.seconds)})`}`)
      .join(', ')
    lines.push(`${row.label}: ${timings}`)
  }

  if (analysis.respellings.length > 0) {
    // A part read from a MIDI file was never spelled: there the advice is where to play a note, not how to write it
    const assumed = analysis.respellings.every(respelling => respelling.assumed)
    lines.push('', assumed ? 'Better played on another string' : 'Better written on another string')
    const seen = new Set<string>()
    for (const respelling of analysis.respellings) {
      const line = respelling.assumed
        ? `${respelling.where}: play the ${respelling.writtenNote} as ${respelling.playAs}`
        : `${respelling.where}: write ${respelling.playAs} for ${respelling.writtenNote}`
      if (!seen.has(line)) lines.push(line)
      seen.add(line)
    }
  }
  return lines.join('\n')
}

