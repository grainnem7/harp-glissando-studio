import { KeyboardEvent, ReactNode } from 'react'
import './boards.css'
import { LeverHarpString } from '../types'
import { calculateLeverHarpPitch } from '../utils/musicTheory'
import { Accidental, LETTERS, Letter, Setting, noteName } from '../theory/harp'
import { GLYPHS, GLYPH_UNITS } from '../notation/musicGlyphs'
import { accidentalOf, leverPicture } from '../theory/leverPicture'

/**
 * The staves: what the harp sounds, written as music.
 *
 * Every symbol is drawn from outlines kept in the app (see musicGlyphs), not
 * from whatever fonts the browser happens to have, so that a clef, a notehead
 * and an accidental are the same shape, size and colour everywhere. Sizes are
 * in staff spaces, as an engraver reckons them: the outlines are four spaces
 * to the em, a notehead one space high.
 */

const NEXT: Record<Accidental, Accidental> = { natural: 'sharp', sharp: 'flat', flat: 'natural' }
const WORD: Record<Accidental, string> = { flat: 'flat', natural: 'natural', sharp: 'sharp' }
/** The outlines are drawn with a note's centre this far above the baseline, in staff spaces. */
const NOTE_CENTRE = 0.536
/** Half the width of a whole note, in staff spaces. */
const HEAD_HALF = 0.83
/** Where the order of sharps and of flats puts each accidental of a key signature: steps above the bottom line of a treble staff. */
const SHARP_ORDER: Array<[Letter, number]> = [['F', 8], ['C', 5], ['G', 9], ['D', 6], ['A', 3], ['E', 7], ['B', 4]]
const FLAT_ORDER: Array<[Letter, number]> = [['B', 4], ['E', 7], ['A', 3], ['D', 6], ['G', 2], ['C', 5], ['F', 1]]

const activate = (action: () => void) => (e: KeyboardEvent<SVGGElement>) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    action()
  }
}

type GlyphName = keyof typeof GLYPHS

/** One music symbol. `y` is its baseline; `x` its left edge, centre or right edge. */
function Mark({ glyph, x, y, space, anchor = 'centre', size = 1 }: {
  glyph: GlyphName
  x: number
  y: number
  space: number
  anchor?: 'left' | 'centre' | 'right'
  size?: number
}) {
  const { d, box } = GLYPHS[glyph]
  const scale = (space * 4 * size) / GLYPH_UNITS
  const left = anchor === 'centre' ? x - ((box[0] + box[2]) / 2) * scale : anchor === 'right' ? x - box[2] * scale : x - box[0] * scale
  return <path className="staff-ink" data-glyph={glyph} d={d} transform={`translate(${left} ${y}) scale(${scale} ${-scale})`} />
}

const widthOf = (glyph: GlyphName, space: number) => ((GLYPHS[glyph].box[2] - GLYPHS[glyph].box[0]) * space * 4) / GLYPH_UNITS

function Lines({ x1, x2, bottomY, space }: { x1: number; x2: number; bottomY: number; space: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map(i => (
        <line key={i} className="staff-line" x1={x1} x2={x2} y1={bottomY - i * space} y2={bottomY - i * space} />
      ))}
    </>
  )
}

function Clef({ kind, x, bottomY, space, size = 1 }: { kind: 'treble' | 'bass'; x: number; bottomY: number; space: number; size?: number }) {
  // The treble clef is drawn from the bottom line; the bass clef hangs from the top line
  return kind === 'treble'
    ? <Mark glyph="trebleClef" x={x} y={bottomY} space={space} anchor="left" size={size} />
    : <Mark glyph="bassClef" x={x} y={bottomY - 0.4 * space - (1 - size) * 3.6 * space} space={space} anchor="left" size={size} />
}

/**
 * Short lines for a note above or below the staff. `step` counts lines and spaces up from the bottom line.
 * Each projects a little beyond the notehead, and less on the side that carries an accidental.
 */
function Ledgers({ x, step, bottomY, space, sign = false, crowded = false }: { x: number; step: number; bottomY: number; space: number; sign?: boolean; crowded?: boolean }) {
  const steps: number[] = []
  for (let s = -2; s >= step; s -= 2) steps.push(s)
  for (let s = 10; s <= step; s += 2) steps.push(s)
  const reach = (HEAD_HALF + 0.3) * space
  const short = (HEAD_HALF + 0.12) * space
  return (
    <>
      {steps.map(s => (
        <line key={s} className="staff-line staff-ledger" x1={x - (sign ? short : reach)} x2={x + (crowded ? short : reach)} y1={bottomY - (s * space) / 2} y2={bottomY - (s * space) / 2} />
      ))}
    </>
  )
}

/** A hollow diamond: the notehead harpists use to show a lever being moved. */
function Diamond({ x, y, space }: { x: number; y: number; space: number }) {
  const w = 0.78 * space
  const h = 0.6 * space
  const inner = 0.5
  return (
    <path
      className="staff-ink"
      fillRule="evenodd"
      d={`M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}L${x} ${y + h}Z M${x - w * inner} ${y}L${x} ${y + h * inner}L${x + w * inner} ${y}L${x} ${y - h * inner}Z`}
    />
  )
}

/** A note on a staff, with its accidental and any ledger lines. */
function Note({ x, step, bottomY, space, accidental, diamond = false, crowded = false }: {
  x: number
  step: number
  bottomY: number
  space: number
  /** The sign to draw before the note, if any. */
  accidental?: Accidental
  diamond?: boolean
  /** The next note stands close and carries a sign: this one's ledger lines stop short of it. */
  crowded?: boolean
}) {
  const y = bottomY - (step * space) / 2
  const baseline = y + NOTE_CENTRE * space
  return (
    <>
      <Ledgers x={x} step={step} bottomY={bottomY} space={space} sign={Boolean(accidental)} crowded={crowded} />
      {accidental && <Mark glyph={accidental} x={x - (HEAD_HALF + 0.3) * space} y={baseline} space={space} anchor="right" />}
      {diamond ? <Diamond x={x} y={y} space={space} /> : <Mark glyph="wholeNote" x={x} y={baseline} space={space} />}
    </>
  )
}

/** The accidentals of a setting as a key signature on a treble staff; returns the drawing and how wide it is. */
function signatureOf(
  setting: Setting, x: number, bottomY: number, space: number, clef: 'treble' | 'bass' = 'treble',
  /** Notes whose place in the signature has just changed: each is highlighted, and one made natural is cancelled with a natural sign, as at any change of key. */
  moved: Array<{ letter: Letter; was: 'flat' | 'sharp' }> = []
): { drawing: ReactNode; width: number } {
  const marks: ReactNode[] = []
  let at = x
  // In the bass clef every accidental of a signature sits a line lower
  const lower = clef === 'bass' ? 2 : 0
  const add = (letter: Letter, step: number, glyph: 'flat' | 'sharp' | 'natural', accent: boolean) => {
    const y = bottomY - ((step - lower) * space) / 2
    const width = widthOf(glyph, space)
    if (accent) {
      marks.push(<rect key={`${clef}${letter}mark`} className="staff-signature-mark" x={at - 0.14 * space} y={y - 1.5 * space} width={width + 0.28 * space} height={3 * space} rx={0.25 * space} />)
    }
    marks.push(<Mark key={`${clef}${letter}`} glyph={glyph} x={at} y={y + NOTE_CENTRE * space} space={space} anchor="left" />)
    at += width + 0.18 * space
  }
  const isMoved = (letter: Letter) => moved.some(move => move.letter === letter)
  // Naturals first, each where the sign it cancels stood
  for (const [letter, step] of FLAT_ORDER) if (setting[letter] === 'natural' && moved.some(move => move.letter === letter && move.was === 'flat')) add(letter, step, 'natural', true)
  for (const [letter, step] of SHARP_ORDER) if (setting[letter] === 'natural' && moved.some(move => move.letter === letter && move.was === 'sharp')) add(letter, step, 'natural', true)
  if (at > x) at += 0.3 * space
  for (const [letter, step] of FLAT_ORDER) if (setting[letter] === 'flat') add(letter, step, 'flat', isMoved(letter))
  for (const [letter, step] of SHARP_ORDER) if (setting[letter] === 'sharp') add(letter, step, 'sharp', isMoved(letter))
  return { drawing: marks, width: at - x }
}

// ---------------------------------------------------------------------------
// One octave of the harp, as set
// ---------------------------------------------------------------------------

interface SettingStaffProps {
  setting: Setting
  /** Called with the next accidental when a note is clicked (natural, then sharp, then flat). */
  onChange?: (letter: Letter, accidental: Accidental) => void
  /** Called when a note is clicked, instead of `onChange`: on a lever harp a click flips that note's levers. */
  onPress?: (letter: Letter) => void
  /** Letters to highlight: notes that have just changed, or change at this step. */
  accent?: Letter[]
  /** A word to put under a note's name, such as "lever up". */
  remarks?: Partial<Record<Letter, string>>
  /** A smaller staff, for lists and the printed chart. */
  small?: boolean
  /** The signs each note can take here. Given these, each is set out under its note to be chosen, the one in force marked. */
  choices?: Partial<Record<Letter, Accidental[]>>
  onChoose?: (letter: Letter, accidental: Accidental) => void
  /** Notes that are not the same in every octave (on a lever harp): none of their signs is marked as chosen. */
  mixed?: Letter[]
}

const SIGN: Record<Accidental, string> = { flat: '♭', natural: '♮', sharp: '♯' }

/**
 * The seven strings of one octave as they sound now, C to B, on a treble
 * staff, each with its name beneath. Click a note to change it; where the
 * signs it can take are set out beneath it, choose one.
 */
export function SettingStaff({ setting, onChange, onPress, accent = [], remarks, small = false, choices, onChoose, mixed = [] }: SettingStaffProps) {
  const choosing = Boolean(choices && onChoose)
  const space = small ? 9 : 14
  const gap = small ? 36 : choosing ? 78 : 58
  const hasRemarks = Boolean(remarks && Object.keys(remarks).length > 0)
  const top = 3.2 * space
  const bottomY = top + 4 * space
  const labelY = bottomY + 3.9 * space
  // The signs to choose from: a row of small squares under each name
  const chip = 23
  const chipHeight = 27
  const chipTop = labelY + 1.05 * space
  const remarkY = choosing ? chipTop + chipHeight + 1.2 * space : labelY + 1.35 * space
  const height = (choosing ? chipTop + chipHeight : labelY) + (hasRemarks ? 2.1 * space : 0.9 * space)
  const clefX = 1.1 * space
  const firstX = clefX + widthOf('trebleClef', space) + 3.4 * space
  const width = firstX + 6 * gap + 2.6 * space
  const interactive = Boolean(onChange || onPress)

  const description = LETTERS.map(l => `${l}${setting[l] === 'natural' ? '' : ` ${WORD[setting[l]]}`}`).join(', ')

  return (
    <svg
      className={`staff ${small ? 'staff-small' : 'staff-large'}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role={interactive ? 'group' : 'img'}
      aria-label={`Notes available: ${description}`}
    >
      <Lines x1={0.5 * space} x2={width - 0.5 * space} bottomY={bottomY} space={space} />
      <Clef kind="treble" x={clefX} bottomY={bottomY} space={space} />

      {LETTERS.map((letter, i) => {
        const x = firstX + i * gap
        const step = i - 2 // C4 sits two steps below the bottom line (E4)
        const accidental = setting[letter]
        const options = choices?.[letter] ?? []
        // A click on the note itself goes on to the next sign it can take
        const next = choosing && options.length > 0 ? options[(options.indexOf(accidental) + 1) % options.length] : NEXT[accidental]
        const press = onPress
          ? () => onPress(letter)
          : choosing && onChoose ? () => onChoose(letter, next) : onChange ? () => onChange(letter, next) : undefined
        const spoken = onPress
          ? `${letter} ${WORD[accidental]}${remarks?.[letter] ? `, ${remarks[letter]}` : ''}. Flip its levers in every octave`
          : `${letter} ${WORD[accidental]}. Change to ${WORD[next]}`

        const chipsLeft = x + 0.3 * space - (options.length * chip + (options.length - 1) * 2) / 2
        return (
          <g key={letter} className="staff-column">
          <g
            className={`staff-note ${press ? 'is-clickable' : ''} ${accent.includes(letter) ? 'is-accent' : ''}`}
            role={press ? 'button' : undefined}
            tabIndex={press ? 0 : undefined}
            aria-label={press ? spoken : undefined}
            onClick={press}
            onKeyDown={press ? activate(press) : undefined}
          >
            <rect className="staff-hit" x={x - gap / 2 + 1} y={2} width={gap - 2} height={height - 4} rx={5} />
            <Note x={x + 0.3 * space} step={step} bottomY={bottomY} space={space} accidental={accidental === 'natural' ? undefined : accidental} />
            <text className="staff-label" x={x + 0.3 * space} y={labelY} textAnchor="middle" fontSize={small ? 12 : 17}>
              {noteName(letter, accidental)}
            </text>
            {/* A rule under the name of a note that has just changed, where the page marks changes that way */}
            {accent.includes(letter) && (
              <line className="staff-under" x1={x + 0.3 * space - 0.95 * space} x2={x + 0.3 * space + 0.95 * space} y1={labelY + 0.5 * space} y2={labelY + 0.5 * space} />
            )}
            {remarks?.[letter] && (
              <text className="staff-remark" x={x + 0.3 * space} y={remarkY} textAnchor="middle" fontSize={small ? 8.5 : 10.5}>
                {remarks[letter]}
              </text>
            )}
          </g>
          {/* The signs this note can take: there while the pointer is on the note, or it has the focus */}
          {choosing && (
            <g className="staff-choices" role="radiogroup" aria-label={`${letter}: ${options.map(option => WORD[option]).join(' or ')}`}>
              {options.map((option, n) => {
                const on = !mixed.includes(letter) && accidental === option
                const choose = () => onChoose?.(letter, option)
                return (
                  <g
                    key={option}
                    className={`staff-choice ${on ? 'is-on' : ''}`}
                    role="radio"
                    aria-checked={on}
                    aria-label={`${letter} ${WORD[option]}`}
                    tabIndex={0}
                    onClick={choose}
                    onKeyDown={activate(choose)}
                  >
                    <rect x={chipsLeft + n * (chip + 2)} y={chipTop} width={chip} height={chipHeight} rx={6} />
                    <text x={chipsLeft + n * (chip + 2) + chip / 2} y={chipTop + chipHeight * 0.72} textAnchor="middle" fontSize={19}>{SIGN[option]}</text>
                    <title>{`${letter} ${WORD[option]}`}</title>
                  </g>
                )
              })}
            </g>
          )}
          </g>
        )
      })}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// A lever harp's setting: the key, and the levers that make it
// ---------------------------------------------------------------------------

const LETTER_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }
interface LeverStaffProps {
  strings: LeverHarpString[]
  /** Strings whose levers move at this step: drawn as diamonds, as harpists write a lever change, and highlighted. */
  changed?: number[]
  /** Called when a single string's note is clicked. */
  onToggleString?: (stringIndex: number) => void
  /** Called when a whole letter's note is clicked. */
  onToggleLetter?: (letter: Letter) => void
  small?: boolean
  /** Write the key as a key signature (the default), or leave it out and let each note carry its own accidental. */
  signature?: boolean
  /** The size of the names under the notes, where the usual size would be too small to read. */
  labelSize?: number
  /** Write only what moves at this step, each as a diamond with its own sign: a lever change as it is marked in a part. */
  onlyChanged?: boolean
  /** The key chosen for the setting, in fifths; without one it is worked out from the levers. */
  chosenKey?: number
  /**
   * The key the harp was in before this setting. A note whose levers all move is a change of key signature only if
   * the key changes with it; strings that go back into the key they had left are each written out, as they were when they left.
   */
  was?: Setting
  /** The widest the drawing may be: past that the notes go on to a second staff, and a third. */
  wrapAt?: number
  /** How large to show it, as a part of its drawn size: the whole drawing, so that nothing is cut off. */
  scale?: number
  /**
   * Take only the room the notes written need, above the staff and below it. Otherwise the staff stands at a fixed
   * height in its frame, which a page of the part relies on.
   */
  fit?: boolean
}

/**
 * A lever setting as a harpist needs it written, and no more. With a key
 * signature, the signature says what every string sounds, so the only notes
 * written are the single strings set apart from it, each at its own pitch
 * (a diamond for one that moves at this step); a note that moves in every
 * octave changes the signature, where it is highlighted. Without a key
 * signature, a note is also written for each letter whose levers are up in
 * every octave. Never the whole range: thirty-four notes say less than three.
 */
function leverStaffParts({ strings, changed = [], onToggleString, onToggleLetter, small = false, signature = true, labelSize, onlyChanged = false, chosenKey, was, wrapAt, fit = false }: LeverStaffProps) {

  const space = small ? 8 : 10
  const gap = small ? 34 : 44
  const { general, raised, odd, inKey: realKey } = leverPicture(strings, chosenKey)
  // A change on its own needs no key signature: each diamond carries its sign. Nor can a harp tuned to no key have one.
  const withSignature = signature && !onlyChanged && realKey
  // A letter whose levers moved in most or all octaves at this step is one change, not five
  const wholly = new Set<Letter>()
  for (const letter of LETTERS) {
    const all = strings.filter(s => s.baseNote[0] === letter)
    const moved = all.filter(s => changed.includes(s.stringIndex))
    if (moved.length > 1 && moved.length * 2 > all.length) wholly.add(letter)
  }

  // A letter that stands outside the key in every octave alike (a raised leading note, say). Each of its strings is
  // written out at its own pitch, as any string apart from the key is; the key signature is left as it is.
  const outside = new Map<Letter, Accidental>()
  for (const letter of LETTERS) {
    const all = strings.filter(s => s.baseNote[0] === letter)
    const sounding = new Set(all.map(s => accidentalOf(calculateLeverHarpPitch(s).note)))
    if (all.length > 1 && sounding.size === 1 && !sounding.has(general[letter])) outside.set(letter, [...sounding][0])
  }
  // Letters whose move here is written once, for every octave: in the key signature, where there is one and the key
  // changes with them; as one diamond where there is none
  const asOne = new Set([...wholly].filter(letter => !outside.has(letter) && (!withSignature || !was || was[letter] !== general[letter])))

  // What to draw after the key signature, left to right
  interface Item {
    key: string
    letter: Letter
    octave: number
    accidental: Accidental
    label: string
    spoken: string
    diamond: boolean
    press?: () => void
  }
  const items: Item[] = []
  for (const letter of LETTERS) {
    if (outside.has(letter)) continue
    const up = raised.includes(letter)
    // The key signature already says which letters are raised, and shows the ones that move here
    if (onlyChanged ? !asOne.has(letter) : withSignature || (!up && !asOne.has(letter))) continue
    const accidental = general[letter]
    items.push({
      key: letter,
      letter,
      octave: 4,
      accidental,
      label: noteName(letter, accidental, asOne.has(letter)),
      spoken: `${letter} ${WORD[accidental]}: lever ${up ? 'up' : 'down'} in every octave`,
      diamond: asOne.has(letter),
      press: onToggleLetter ? () => onToggleLetter(letter) : undefined
    })
  }
  // A setting is written from the bottom string up; a change, in the order the levers are moved, which is the instruction
  const inOrder = onlyChanged
    ? [...strings].sort((a, b) => (changed.indexOf(a.stringIndex) + 1 || 999) - (changed.indexOf(b.stringIndex) + 1 || 999) || a.stringIndex - b.stringIndex)
    : [...strings].sort((a, b) => a.stringIndex - b.stringIndex)
  for (const string of inOrder) {
    const letter = string.baseNote[0] as Letter
    const apart = odd.includes(string)
    const moved = changed.includes(string.stringIndex) && (apart || !asOne.has(letter))
    if (onlyChanged ? !moved : !apart && !moved) continue
    const accidental = accidentalOf(calculateLeverHarpPitch(string).note)
    items.push({
      key: `string-${string.stringIndex}`,
      letter,
      octave: string.octave,
      accidental,
      label: `${noteName(letter, accidental, true)}${string.octave}`,
      spoken: `${letter} ${WORD[accidental]} ${string.octave}: ${apart && !outside.has(letter) ? 'this string only, ' : ''}lever ${string.leverEngaged ? 'up' : 'down'}`,
      diamond: moved,
      press: onToggleString ? () => onToggleString(string.stringIndex) : undefined
    })
  }
  const allDown = strings.every(string => !string.leverEngaged)

  const clefOf = (item: Item): 'treble' | 'bass' => (item.octave < 4 ? 'bass' : 'treble')
  // Bottom line: E4 in the treble clef, G2 in the bass
  const stepOf = (item: Item) => item.octave * 7 + LETTER_INDEX[item.letter] - (clefOf(item) === 'treble' ? 4 * 7 + 2 : 2 * 7 + 4)
  // Room above the staff for the highest note written and its sign, and below it for the lowest and the names
  const [highest, lowest] = [Math.max(8, ...items.map(stepOf)), Math.min(0, ...items.map(stepOf))]
  const top = (fit ? Math.max(2.3, (highest - 8) / 2 + 2.7) : 4.6) * space
  const bottomY = top + 4 * space
  const labelY = bottomY + (fit ? Math.max(3.4, -lowest / 2 + 3.2) : 5.2) * space
  const height = labelY + 0.9 * space
  const clefX = 0.9 * space
  const signatureX = clefX + Math.max(widthOf('trebleClef', space), widthOf('bassClef', space)) + 0.9 * space
  // The staff opens in the clef of its first note: never a clef and at once another
  const opening: 'treble' | 'bass' = items.length > 0 ? clefOf(items[0]) : 'treble'
  // A letter raised to a natural was flat before; one let down to a natural was sharp
  const moved = withSignature ? [...asOne].map(letter => ({ letter, was: raised.includes(letter) ? 'flat' as const : 'sharp' as const })) : []
  const signatureWidth = withSignature ? signatureOf(general, signatureX, bottomY, space, opening, moved).width : 0
  // Where the notes begin: straight after the signature, with no line between
  const barX = signatureX + signatureWidth + (signatureWidth > 0 ? 0.6 * space : 0)
  const firstX = barX + 0.5 * gap + 0.6 * space
  let at = firstX
  let clef = opening
  let line = 0
  /** The clef each staff of the drawing opens in. */
  const opens: Array<'treble' | 'bass'> = [opening]
  let widest = 0
  const drawn = items.map(item => {
    const wanted = clefOf(item)
    let change = wanted !== clef
    // Too wide: the notes go on, on a staff below
    if (wrapAt && at > firstX && at + (change ? 0.75 * gap : 0) + 0.7 * gap > wrapAt) {
      widest = Math.max(widest, at - 0.3 * gap)
      line++
      opens.push(wanted)
      at = firstX
      change = false
    }
    let clefChange: ReactNode = null
    if (change) {
      // A small clef where the register changes, as in any score
      clefChange = <Clef kind={wanted} x={at - 0.55 * gap} bottomY={bottomY} space={space} size={0.72} />
      at += 0.75 * gap
    }
    clef = wanted
    const x = at
    at += gap
    return { ...item, x, step: stepOf(item), clefChange, line }
  })
  const width = Math.max(widest, at - 0.3 * gap, barX + (onlyChanged ? 40 : small ? 96 : 150))

  // With nothing set apart there is nothing to write but the key signature; say so where even that is empty
  const remark = items.length > 0 || onlyChanged ? '' : allDown ? 'every lever down' : withSignature && signatureWidth === 0 ? 'no sharps or flats' : ''
  const inKey = withSignature ? `key signature of ${(['flat', 'sharp'] as const).map(kind => {
    const count = LETTERS.filter(letter => general[letter] === kind).length
    return count > 0 ? `${count} ${kind}${count === 1 ? '' : 's'}` : ''
  }).filter(Boolean).join(' and ') || 'no sharps or flats'}` : ''
  const movedInKey = withSignature
    ? [...asOne].map(letter => `${letter} ${WORD[general[letter]]} from here: lever ${raised.includes(letter) ? 'up' : 'down'} in every octave`)
    : []
  const description = [
    inKey, ...movedInKey,
    items.length === 0 ? (allDown ? 'every lever down' : movedInKey.length > 0 ? '' : 'no string set apart') : items.map(item => item.spoken).join('; ')
  ].filter(Boolean).join('; ')

  const body = (
    <>
      {opens.map((kind, index) => (
        <g key={index} transform={index > 0 ? `translate(0 ${index * height})` : undefined}>
          <Lines x1={0.4 * space} x2={width - 0.4 * space} bottomY={bottomY} space={space} />
          <Clef kind={kind} x={clefX} bottomY={bottomY} space={space} />
          {/* The key signature on every staff, in its clef; what changes in it is marked once, where it changes */}
          {withSignature && signatureOf(general, signatureX, bottomY, space, kind, index === 0 ? moved : []).drawing}

          {index === 0 && remark && (
            <text className="staff-remark" x={barX + 1.2 * space} y={bottomY + 2.6 * space} fontSize={small ? 10 : 12}>{remark}</text>
          )}

          {drawn.filter(item => item.line === index).map(item => (
            <g
              key={item.key}
              className={`staff-note ${item.press ? 'is-clickable' : ''} ${item.diamond ? 'is-accent' : ''}`}
              role={item.press ? 'button' : undefined}
              tabIndex={item.press ? 0 : undefined}
              aria-label={item.press ? `${item.spoken}. Flip` : undefined}
              onClick={item.press}
              onKeyDown={item.press ? activate(item.press) : undefined}
            >
              {item.clefChange}
              <rect className="staff-hit" x={item.x - gap / 2 + 1} y={2} width={gap - 2} height={height - 4} rx={4} />
              <Note x={item.x + 0.3 * space} step={item.step} bottomY={bottomY} space={space} accidental={item.accidental} diamond={item.diamond} />
              <text className="staff-label" x={item.x + 0.3 * space} y={labelY + (labelSize ? labelSize * 0.35 : 0)} textAnchor="middle" fontSize={labelSize ?? (small ? 11 : 13)}>{item.label}</text>
              <title>{item.spoken}</title>
            </g>
          ))}
        </g>
      ))}
    </>
  )
  return { width, height: height * opens.length, description, body }
}

export function LeverStaff(props: LeverStaffProps) {
  const { width, height, description, body } = leverStaffParts(props)
  return (
    <svg
      className={`staff staff-lever ${props.small ? 'staff-small' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width * (props.scale ?? 1)}
      height={height * (props.scale ?? 1)}
      role={props.onToggleString || props.onToggleLetter ? 'group' : 'img'}
      aria-label={`Lever setting: ${description}`}
    >
      {body}
    </svg>
  )
}

/** The same drawing as a group, to be set into a larger one (a page of the part): it brings no frame of its own. */
export function LeverStaffMark(props: LeverStaffProps) {
  const { description, body } = leverStaffParts(props)
  return (
    <g className="staff-lever" role="img" aria-label={`Lever setting: ${description}`}>
      {body}
    </g>
  )
}

// ---------------------------------------------------------------------------
// The twelve notes on a staff, for saying which are wanted
// ---------------------------------------------------------------------------

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SHIFT_OF: Record<Accidental, number> = { flat: -1, natural: 0, sharp: 1 }

interface NotePickStaffProps {
  /** The notes wanted, as pitch classes (0 is C). */
  wanted: number[]
  /** How each of the twelve notes is to be written: the string that plays it, where the harp has it. */
  spell: (pitchClass: number) => { letter: Letter; accidental: Accidental }
  /** Notes wanted that the harp does not have as it is set: drawn in red. */
  missing?: number[]
  onToggle: (pitchClass: number) => void
}

/**
 * An octave of the twelve notes on a treble staff, from middle C. The ones
 * wanted are written in ink, the rest faintly; click a note to want it or not.
 */
export function NotePickStaff({ wanted, spell, missing = [], onToggle }: NotePickStaffProps) {
  const space = 9
  const gap = 27
  const top = 3.4 * space
  const bottomY = top + 4 * space
  const height = bottomY + 3.6 * space
  const clefX = 0.8 * space
  const startX = clefX + widthOf('trebleClef', space) + 1.9 * space
  const width = startX + 11 * gap + 1.4 * space
  return (
    <svg className="staff staff-pick" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="group" aria-label="The twelve notes: click the ones the music uses">
      <Lines x1={0.4 * space} x2={width - 0.4 * space} bottomY={bottomY} space={space} />
      <Clef kind="treble" x={clefX} bottomY={bottomY} space={space} />
      {Array.from({ length: 12 }, (_, pc) => {
        const { letter, accidental } = spell(pc)
        // In the octave from middle C: B sharp is written below it, C flat above the B
        const octave = Math.round((60 + pc - SEMITONES[letter] - SHIFT_OF[accidental]) / 12) - 1
        const step = octave * 7 + LETTER_INDEX[letter] - (4 * 7 + 2)
        const on = wanted.includes(pc)
        const x = startX + pc * gap
        return (
          <g
            key={pc}
            className={`staff-note is-clickable ${on ? '' : 'is-faint'} ${missing.includes(pc) ? 'is-missing' : ''}`}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={`${letter} ${WORD[accidental]}`}
            onClick={() => onToggle(pc)}
            onKeyDown={activate(() => onToggle(pc))}
          >
            <rect className="staff-hit" x={x - gap / 2 + 1} y={2} width={gap - 2} height={height - 4} rx={4} />
            <Note x={x + 0.3 * space} step={step} bottomY={bottomY} space={space} accidental={accidental === 'natural' ? undefined : accidental} />
          </g>
        )
      })}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Every string of the lever harp, under the harp itself
// ---------------------------------------------------------------------------

interface LeverRangeStaffProps {
  strings: LeverHarpString[]
  /** Called when a note is clicked: flip that one string's lever. `more` is true with Shift held. */
  onToggle?: (stringIndex: number, more?: boolean) => void
  /** Write the key as a key signature on both staves; a note then carries a sign only where it departs from it. */
  signature?: boolean
  /** Under the staff, draw every string with its lever, and the note it sounds by name. */
  rail?: boolean
  /** Strings whose lever is not where it was in the setting before: marked. */
  changed?: number[]
  /** Strings a click would flip just now: shown ready to move. */
  ready?: number[]
  /** The pointer is over a string, or has left them all. */
  onOver?: (stringIndex: number | null, more?: boolean) => void
  /** The key chosen for the setting, in fifths; without one it is worked out from the levers. */
  chosenKey?: number
}

/**
 * Every string of the lever harp as it sounds now, lowest on the left as on
 * the instrument above: the bass strings on the lower staff, the rest on the
 * upper. A string whose lever is up is highlighted. It fills the width it is
 * given, so it is as large as the screen allows.
 */
export function LeverRangeStaff({ strings, onToggle, signature = false, rail = false, changed = [], ready = [], onOver, chosenKey }: LeverRangeStaffProps) {
  const space = 10
  // With the levers drawn there is room for a sign before any note without it touching the one before
  const gap = rail ? 33 : 29
  const { general, inKey } = leverPicture(strings, chosenKey)
  const withSignature = signature && inKey
  // The two staves are braced, as a harp's are; the line that joins them stands just inside the brace
  const edge = 15
  const signatureX = edge + 8 + Math.max(widthOf('trebleClef', space), widthOf('bassClef', space)) + space
  const upperSignature = withSignature ? signatureOf(general, signatureX, 0, space, 'treble') : { drawing: null, width: 0 }
  const left = Math.max(withSignature ? signatureX + upperSignature.width + 1.2 * space : 70, rail ? 78 : 0)
  // Room above the upper staff for the top strings' ledger lines, and below the lower one for the bottom strings'
  const trebleBottom = 1.4 * space + 4.8 * space + 4 * space
  const bassBottom = trebleBottom + 3.4 * space + 4 * space
  // The top of each string, drawn from the instrument. The string is wound on its tuning pin and comes down
  // past a small bridge pin. Some way below is the lever: a bracket that sits on the string, with a handle
  // ending in a rounded paddle. The handle hangs down from the bracket when the lever is off and is flipped
  // up when it is on. The C and F handles are marked red and blue, as makers mark them.
  const leverTop = bassBottom + 3.9 * space
  const stem = 70
  const pin = leverTop + 5
  const bracket = pin + 25
  const hinge = bracket + 4
  const labelY = rail ? leverTop + stem + 2.2 * space : bassBottom + 4.5 * space
  const height = rail ? labelY + 1.9 * space : labelY + 0.9 * space
  const width = left + strings.length * gap + 4
  const xOf = (index: number) => left + (index + 0.5) * gap
  /** The sign each string's note carries, if any. */
  const signs = strings.map(string => {
    const { note } = calculateLeverHarpPitch(string)
    const [letter, accidental] = [note[0] as Letter, accidentalOf(note)]
    const moved = changed.includes(string.stringIndex)
    return withSignature
      ? (accidental === general[letter] && !(rail && moved) ? undefined : accidental)
      : accidental === 'natural' && !(rail && moved && !string.leverEngaged) ? undefined : accidental
  })
  const braceTop = trebleBottom - 4 * space
  const braceHeight = bassBottom - braceTop

  return (
    <svg
      className="staff staff-range"
      viewBox={`0 0 ${width} ${height}`}
      role={onToggle ? 'group' : 'img'}
      aria-label="Every string of the lever harp, as it sounds now"
    >
      <path
        className="staff-ink staff-brace"
        d={GLYPHS.brace.d}
        transform={`translate(${edge - 3 - 10.5} ${bassBottom}) scale(${10.5 / 161} ${-braceHeight / 1000}) translate(-50 0)`}
      />
      <Lines x1={edge} x2={width - 4} bottomY={trebleBottom} space={space} />
      <Lines x1={edge} x2={width - 4} bottomY={bassBottom} space={space} />
      <line className="staff-line staff-system" x1={edge} x2={edge} y1={trebleBottom - 4 * space} y2={bassBottom} />
      <Clef kind="treble" x={edge + 8} bottomY={trebleBottom} space={space} />
      <Clef kind="bass" x={edge + 8} bottomY={bassBottom} space={space} />
      {withSignature && signatureOf(general, signatureX, trebleBottom, space, 'treble').drawing}
      {withSignature && signatureOf(general, signatureX, bassBottom, space, 'bass').drawing}

      {strings.map((string, index) => {
        const { note } = calculateLeverHarpPitch(string)
        const letter = note[0] as Letter
        const accidental = accidentalOf(note)
        const upper = string.octave >= 4
        // Bottom line: E4 on the upper staff, G2 on the lower
        const step = string.octave * 7 + LETTER_INDEX[letter] - (upper ? 4 * 7 + 2 : 2 * 7 + 4)
        const x = xOf(index)
        const toggle = onToggle ? () => onToggle(string.stringIndex) : undefined
        const spoken = `${noteName(letter, accidental)}${string.octave}`
        const moved = changed.includes(string.stringIndex)
        return (
          <g
            key={string.stringIndex}
            className={`staff-note ${toggle ? 'is-clickable' : ''} ${string.leverEngaged ? 'is-raised' : ''} ${moved ? 'is-moved' : ''} ${ready.includes(string.stringIndex) ? 'is-ready' : ''}`}
            role={toggle ? (rail ? 'switch' : 'button') : undefined}
            aria-checked={toggle && rail ? string.leverEngaged : undefined}
            // With the levers drawn the strings are one stop for the Tab key, and the arrow keys move along them
            tabIndex={toggle ? (rail && index > 0 ? -1 : 0) : undefined}
            aria-label={toggle ? `${spoken}, lever ${string.leverEngaged ? 'up' : 'down'}` : undefined}
            onClick={onToggle ? e => onToggle(string.stringIndex, e.shiftKey) : undefined}
            onKeyDown={toggle ? e => {
              if (rail && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
                e.preventDefault()
                const next = e.key === 'ArrowRight' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling
                if (next instanceof SVGGElement && next.classList.contains('staff-note')) next.focus()
              } else if (rail && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                onToggle?.(string.stringIndex, e.shiftKey)
              } else {
                activate(toggle)(e)
              }
            } : undefined}
            onPointerEnter={onOver ? e => onOver(string.stringIndex, e.shiftKey) : undefined}
            onPointerLeave={onOver ? () => onOver(null) : undefined}
            onFocus={onOver ? () => onOver(string.stringIndex) : undefined}
            onBlur={onOver ? () => onOver(null) : undefined}
          >
            <rect className="staff-hit" x={x - gap / 2 + 1} y={3} width={gap - 2} height={(rail ? labelY + 0.9 * space : height) - 6} rx={4} />
            {rail && (
              <>
                <line
                  className={`staff-string ${letter === 'C' ? 'is-c' : letter === 'F' ? 'is-f' : ''}`}
                  x1={x + 0.25 * space}
                  x2={x + 0.25 * space}
                  y1={pin}
                  y2={leverTop + stem}
                />
                {/* Below a lever that is on, the string is stopped: drawn firmer */}
                {string.leverEngaged && (
                  <line
                    className={`staff-string is-stopped ${letter === 'C' ? 'is-c' : letter === 'F' ? 'is-f' : ''}`}
                    x1={x + 0.25 * space}
                    x2={x + 0.25 * space}
                    y1={bracket + 8}
                    y2={leverTop + stem}
                  />
                )}
                <circle className="staff-pin" cx={x + 0.25 * space - 3} cy={pin} r={3} />
                <circle className="staff-bridge-pin" cx={x + 0.25 * space + 1.6} cy={pin + 11} r={1.1} />
                <rect className="staff-lever-bracket" x={x + 0.25 * space - 2.8} y={bracket} width={5.6} height={8} rx={1.4} />
                {/* The handle: the same paddle whether hanging or flipped up, turned about its place on the bracket */}
                <g transform={`translate(${x + 0.25 * space - 2.2} ${hinge}) rotate(${string.leverEngaged ? -26 : 188})`}>
                  <path className="staff-lever-handle" d="M-0.8 0 L-2.2 -12 A2.6 2.6 0 1 1 2.2 -12 L0.8 0 Z" />
                  {(letter === 'C' || letter === 'F') && <circle className={`staff-lever-mark ${letter === 'C' ? 'is-c' : 'is-f'}`} cx={0} cy={-13.2} r={1.4} />}
                </g>
                {moved && <line className="staff-under" x1={x + 0.25 * space - 9} x2={x + 0.25 * space + 9} y1={labelY + 5} y2={labelY + 5} />}
              </>
            )}
            {/* Without the levers drawn, a string whose lever is up has its name in the highlighter */}
            {!rail && string.leverEngaged && <rect className="staff-raised" x={x - gap / 2 + 2.5} y={labelY - 12} width={gap - 4} height={16.5} rx={3} />}
            {/* A faint line where each octave begins, to count by */}
            {letter === 'C' && index > 0 && (() => {
              // Where this C carries a sign, the line stops for it and goes on beyond
              const [top, bottom] = [trebleBottom - 4 * space, bassBottom]
              const at = (upper ? trebleBottom : bassBottom) - (step * space) / 2
              const clear = signs[index] ? [Math.max(top, at - 1.9 * space), Math.min(bottom, at + 1.9 * space)] : null
              return clear ? (
                <>
                  {clear[0] > top && <line className="staff-octave" x1={x - gap / 2} x2={x - gap / 2} y1={top} y2={clear[0]} />}
                  {clear[1] < bottom && <line className="staff-octave" x1={x - gap / 2} x2={x - gap / 2} y1={clear[1]} y2={bottom} />}
                </>
              ) : <line className="staff-octave" x1={x - gap / 2} x2={x - gap / 2} y1={top} y2={bottom} />
            })()}
            <Note
              x={x + 0.25 * space}
              step={step}
              bottomY={upper ? trebleBottom : bassBottom}
              space={space}
              accidental={signs[index]}
              diamond={rail && moved}
              crowded={Boolean(signs[index + 1])}
            />
            {rail && letter === 'C' && string.octave === 4 && (
              <text className="staff-remark" x={x + 0.25 * space} y={labelY + 15} textAnchor="middle" fontSize={8.5}>middle C</text>
            )}
            <text className="staff-label" x={x + 0.25 * space} y={labelY} textAnchor="middle" fontSize={11.5}>
              {noteName(letter, accidental)}
              {letter === 'C' && <tspan className="staff-octave-number" fontSize={8} dy={2}>{string.octave}</tspan>}
            </text>
            {!rail && <title>{`${spoken} · lever ${string.leverEngaged ? 'up' : 'down'}`}</title>}
          </g>
        )
      })}

      {rail && (
        <>
          <text className="staff-rowname" x={8} y={hinge + 3}>Levers</text>
          <text className="staff-rowname" x={8} y={labelY - 1}>Sounds</text>
        </>
      )}
    </svg>
  )
}
