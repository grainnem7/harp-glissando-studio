import { Letter, Setting } from '../theory/harp'
import { OpenTuning } from '../theory/levers'

/**
 * A marked part as it is shown for reading and printing: the file, and what
 * each marking written into it is, so that a pedal setting can be drawn as a
 * diagram and a lever setting as a little staff, and each be put exactly
 * where the composer wants it.
 */

/** One marking in the part: what the file says in words, and what it means on the instrument. */
export interface ViewedMarking {
  /** Ids of the elements in the file that carry it. */
  directions: string[]
  /** A full setting, pedals or levers to move, or the lever harp's opening statement. */
  kind: 'setting' | 'change' | 'heading'
  text: string
  /** "2nd time:" and the like. */
  when?: string
  at: number
  /** Where that is, in words: "bar 12, beat 3". */
  where?: string
  setting?: Setting
  changed?: Letter[]
  levers?: boolean[]
  flipped?: number[]
  /** True for words that say how to play a note this time through ("1st time play as D♯"): always words, never a drawing. */
  playAs?: boolean
}

export interface MarkedPartView {
  xml: string
  title: string
  /** Which part of the file is the harp, counting from 0. */
  harpPart: number
  /** The name to save the file under. */
  fileName: string
  markings: ViewedMarking[]
  /** How the lever harp is tuned, for drawing its settings; absent for the pedal harp. */
  tuning?: OpenTuning
}

/** How one marking is shown: moved from where the engraver put it, enlarged, as a drawing or in letters, or left out. */
export interface MarkLayout {
  /** Moved by this much, in pixels at the usual staff size (ten to a staff space). */
  dx: number
  dy: number
  scale: number
  form?: MarkForm
  hidden?: boolean
}

export type MarkForm = 'drawing' | 'letters'

export interface PartLayout {
  /** How many markings this was made for: a layout for a different marking of the part is not used. */
  count: number
  /** How pedal and lever changes are shown unless one is set otherwise. Settings are drawn. */
  changesAs: MarkForm
  /** The size of every drawing, 1 being the usual. */
  size: number
  items: Record<number, MarkLayout>
}

export const NO_MOVE: MarkLayout = { dx: 0, dy: 0, scale: 1 }

/**
 * Pedal changes are written in letters, as harpists write them; a lever change
 * is a diamond on a staff, at the pitch of the string whose lever moves.
 */
export const emptyLayout = (count: number, lever = false): PartLayout => ({ count, changesAs: lever ? 'drawing' : 'letters', size: 1, items: {} })

const LAYOUT_KEY = 'harp-lab-part-layout:'

/** The layout kept for a part, if it was made for the same markings. */
export function readLayout(name: string, count: number, lever = false): PartLayout {
  try {
    const kept = JSON.parse(localStorage.getItem(LAYOUT_KEY + name) ?? 'null') as PartLayout | null
    if (kept && kept.count === count && typeof kept.items === 'object' && kept.items) {
      return { ...emptyLayout(count, lever), ...kept }
    }
  } catch {
    /* nothing kept, or it cannot be read */
  }
  return emptyLayout(count, lever)
}

export function saveLayout(name: string, layout: PartLayout): void {
  try {
    localStorage.setItem(LAYOUT_KEY + name, JSON.stringify(layout))
  } catch {
    /* no room, or private browsing: the layout lasts as long as the page */
  }
}

/** How a marking is shown: as set for it, otherwise drawn if it is a setting and as chosen for changes. */
export const formOf = (marking: ViewedMarking, layout: PartLayout, index: number): MarkForm =>
  layout.items[index]?.form ?? (marking.kind === 'change' ? layout.changesAs : 'drawing')

/**
 * A marking as it is shown: with the number it has in the part, which its
 * layout is kept under, and the numbers of all the markings drawn in it.
 */
export type ShownMarking = ViewedMarking & { id: number; members: number[] }

/**
 * The markings as they are shown. In letters, each as it was written. Drawn,
 * changes that follow close on one another become one drawing (a diagram for
 * every pedal of a busy bar would bury the music), so long as no pedal or
 * lever moves twice among them: then the first position would be lost.
 */
export function shownMarkings(markings: ViewedMarking[], layout: PartLayout): ShownMarking[] {
  const shown: ShownMarking[] = []
  /** How far apart, in quarter notes, changes may be and still be drawn together. */
  const near = 4
  markings.forEach((marking, id) => {
    const last = shown[shown.length - 1]
    const drawn = (m: ViewedMarking, index: number) => m.kind === 'change' && !m.playAs && formOf(m, layout, index) === 'drawing' && !layout.items[index]?.hidden
    const again = last && (
      (marking.changed ?? []).some(letter => last.changed?.includes(letter))
      || (marking.flipped ?? []).some(string => last.flipped?.includes(string))
    )
    if (last && drawn(marking, id) && drawn(last, last.id) && last.when === marking.when && marking.at - last.at <= near && !again && layout.items[id] === undefined) {
      shown[shown.length - 1] = {
        ...last,
        directions: [...last.directions, ...marking.directions],
        text: `${last.text} ${marking.text}`.replace(/\n/g, ' '),
        setting: marking.setting ?? last.setting,
        changed: [...(last.changed ?? []), ...(marking.changed ?? [])],
        levers: marking.levers ?? last.levers,
        flipped: [...(last.flipped ?? []), ...(marking.flipped ?? [])],
        members: [...last.members, id]
      }
    } else {
      shown.push({ ...marking, id, members: [id] })
    }
  })
  return shown
}

/**
 * What stands in the engraved page for a group of markings until the drawings
 * take their place: one character, from a range no music uses, that says
 * which group it is. One character is narrow, so the engraver sets it at its
 * note and does not push it about to keep it clear of its neighbours.
 */
const FIRST_TOKEN = 0xe000
export const tokenOf = (group: number): string => String.fromCodePoint(FIRST_TOKEN + group)

/** The groups whose tokens are in a piece of engraved text, in order. */
export const groupsIn = (text: string): number[] =>
  Array.from(text).map(char => (char.codePointAt(0) ?? 0) - FIRST_TOKEN).filter(group => group >= 0 && group < 6400)

/** Markings that share an element in the file are found, and placed, together. */
export function groupMarkings(markings: ViewedMarking[]): number[][] {
  const groups: number[][] = []
  const byDirection = new Map<string, number>()
  markings.forEach((marking, index) => {
    const direction = marking.directions[0] ?? `none-${index}`
    const group = byDirection.get(direction)
    if (group === undefined) {
      byDirection.set(direction, groups.length)
      groups.push([index])
    } else {
      groups[group].push(index)
    }
  })
  return groups
}

/**
 * The marked file with each marking replaced by a token on as many lines as
 * its drawing will be high, so that the engraver leaves room under the staff
 * for it and says where it belongs. `room` gives that height for a group, and
 * how many letters wide to keep clear (one, for a marking that should stand
 * exactly at its note whatever is beside it).
 */
export function withPlaceholders(
  xml: string,
  markings: ViewedMarking[],
  groups: number[][],
  room: (group: number[]) => { lines: number; letters: number }
): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) return xml
  const byId = new Map<string, Element>()
  for (const direction of Array.from(doc.getElementsByTagName('direction'))) {
    const id = direction.getAttribute('id')
    if (id) byId.set(id, direction)
  }
  groups.forEach((group, number) => {
    const ids = new Set(group.flatMap(index => markings[index].directions))
    const [first, ...others] = [...ids].map(id => byId.get(id)).filter((el): el is Element => Boolean(el))
    if (!first) return
    for (const other of others) other.parentNode?.removeChild(other)
    for (const type of Array.from(first.children).filter(child => child.tagName === 'direction-type')) first.removeChild(type)
    // One token finds it; the rest of the line only keeps the place clear, where the drawing is wide
    const { lines, letters } = room(group)
    const line = tokenOf(number) + '0'.repeat(Math.max(0, letters - 1))
    const type = doc.createElementNS(first.namespaceURI, 'direction-type')
    const words = doc.createElementNS(first.namespaceURI, 'words')
    words.textContent = Array.from({ length: Math.max(1, lines) }, () => line).join('\n')
    type.appendChild(words)
    first.insertBefore(type, first.firstChild)
  })

  // The engraver runs together everything written on one note of one staff, wherever each was to stand.
  // Where a marking for between the staves shares its note with one for above the upper staff, it is
  // given here as "above the lower staff", which is the same place, so that the two stay apart.
  const staffOf = (direction: Element) => Array.from(direction.children).find(child => child.tagName === 'staff')
  for (const direction of byId.values()) {
    const neighbour = direction.previousElementSibling
    const [staff, other] = [staffOf(direction), neighbour ? staffOf(neighbour) : undefined]
    if (!direction.parentNode || !neighbour || neighbour.tagName !== 'direction' || !neighbour.getAttribute('id')) continue
    if (!staff || !other || staff.textContent !== '1' || other.textContent !== '1') continue
    if (direction.getAttribute('placement') === 'below' && neighbour.getAttribute('placement') === 'above') {
      direction.setAttribute('placement', 'above')
      staff.textContent = '2'
    } else if (direction.getAttribute('placement') === 'above' && neighbour.getAttribute('placement') === 'below') {
      neighbour.setAttribute('placement', 'above')
      other.textContent = '2'
    }
  }
  return new XMLSerializer().serializeToString(doc)
}
