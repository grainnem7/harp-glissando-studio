import { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import './viewer.css'
import { LeverStaffMark } from './Staff'
import { diagramGeometry, markSpan } from '../export/pedalDiagram'
import { PEDAL_ORDER, settingToText } from '../theory/harp'
import { OpenTuning } from '../theory/levers'
import { generateLeverHarpStrings } from '../utils/musicTheory'
import { useKeySignature } from '../hooks/useKeySignature'
import {
  MarkForm, MarkLayout, MarkedPartView, NO_MOVE, PartLayout, ShownMarking, ViewedMarking,
  emptyLayout, formOf, groupMarkings, groupsIn, readLayout, saveLayout, shownMarkings, withPlaceholders
} from './markedView'

interface ScoreViewerProps {
  view: MarkedPartView
  /** How many parts the file has. */
  partCount: number
  onClose: () => void
  onDownload: () => void
}

/**
 * The engraver lays a page out to the width of the element it draws in, at ten
 * pixels to a staff space. Drawing always into this width makes an A4 page 120
 * spaces across, so the staff is 7 mm high (the usual size for a part) whatever
 * the size of the window, and what is printed never depends on the screen.
 */
const SHEET_WIDTH = 1200
/** One family name (the engraver takes no list of them): see viewer.css. */
const SCORE_FONT = 'Harp Lab Score'
const STAFF_MM = 7
const STAFF_SIZES = { least: 5, most: 9, step: 0.5 }

// Sizes of what is drawn on the page, in pixels at the usual staff size (ten to a staff space)
/** Words in the part, as the engraver sets them. */
const TEXT_SIZE = 20
const LINE = 22
/** "2nd time:" over a marking. */
const WHEN_SIZE = 15
const WHEN_ROOM = 19
/** A pedal diagram about a staff high. */
const DIAGRAM_UNIT = 9.5
/** The lever staff, drawn for a chart, a little smaller than a staff of the part: a cue, but one that can be read. */
const LEVER_SCALE = 0.9
const LEVER_HEIGHT = 130 * LEVER_SCALE
/** Markings whose tops the engraver set within this of one another stand under the same staff, and are put on one line. */
const ROW_GAP = 72
/** How far along the line a marking may be moved from its note to clear its neighbour, before it is put under it instead. */
const NUDGE = 44

/** What a marking can be drawn as, if anything: a pedal diagram or a little staff of levers. */
const drawable = (marking: ViewedMarking, tuning: OpenTuning | undefined): boolean =>
  !marking.playAs && (Boolean(marking.setting) || Boolean(marking.levers && tuning))

const linesOf = (marking: ViewedMarking): string[] => marking.text.split('\n').filter(line => line.trim() !== '')

/** About how much room a marking takes on the page, before it is measured. */
function roomFor(marking: ViewedMarking, form: MarkForm, tuning: OpenTuning | undefined): { width: number; height: number } {
  const when = marking.when ? WHEN_ROOM : 0
  if (form === 'drawing' && marking.setting) {
    const geometry = diagramGeometry(DIAGRAM_UNIT)
    return { width: geometry.width, height: geometry.height + when }
  }
  if (form === 'drawing' && marking.levers && tuning) {
    const notes = (marking.flipped?.length ?? 0) + 1
    const width = marking.kind === 'change' ? 40 + 34 * notes : 96 + 34 * notes
    return { width: width * LEVER_SCALE, height: LEVER_HEIGHT + when + (marking.kind === 'heading' ? LINE : 0) }
  }
  const lines = linesOf(marking)
  return { width: Math.max(...lines.map(line => line.length), 1) * 10.5, height: lines.length * LINE + when }
}

/** One marking as it stands on the page, its top left corner at the origin. */
function MarkContent({ marking, form, tuning, keySignature }: {
  marking: ViewedMarking
  form: MarkForm
  tuning?: OpenTuning
  keySignature: boolean
}) {
  const top = marking.when ? WHEN_ROOM : 0
  const when = marking.when && (
    <text className="score-mark-when" x={0} y={WHEN_SIZE - 2} fontSize={WHEN_SIZE}>{marking.when}</text>
  )

  if (form === 'drawing' && marking.setting) {
    const setting = marking.setting
    const g = diagramGeometry(DIAGRAM_UNIT)
    return (
      <>
        {when}
        <g transform={`translate(0 ${top})`} stroke="#000" strokeWidth={g.stroke} fill="none" role="img" aria-label={`Pedal diagram: ${settingToText(setting)}`}>
          <line x1={0} y1={g.lineY} x2={g.width} y2={g.lineY} />
          <line x1={g.dividerX} y1={g.lineY - g.markLength * 1.25} x2={g.dividerX} y2={g.lineY + g.markLength * 1.25} />
          {PEDAL_ORDER.map((letter, i) => {
            const [y1, y2] = markSpan(g, setting[letter])
            // At a change, the pedals that move are drawn heavier, so that the eye finds them
            const moves = marking.kind === 'change' && marking.changed?.includes(letter)
            return <line key={letter} x1={g.marks[i]} x2={g.marks[i]} y1={y1} y2={y2} strokeWidth={moves ? g.stroke * 2.1 : undefined} />
          })}
        </g>
      </>
    )
  }

  if (form === 'drawing' && marking.levers && tuning) {
    const levers = marking.levers
    const strings = generateLeverHarpStrings(tuning).map((string, i) => ({ ...string, leverEngaged: Boolean(levers[i]) }))
    // The opening statement keeps its first line (how the harp is tuned); the staff says the rest
    const heading = marking.kind === 'heading' ? linesOf(marking)[0] : ''
    return (
      <>
        {when}
        {heading && <text x={0} y={top + TEXT_SIZE - 3} fontSize={TEXT_SIZE - 2}>{heading}</text>}
        <g transform={`translate(0 ${top + (heading ? LINE : 0)}) scale(${LEVER_SCALE})`}>
          <LeverStaffMark strings={strings} changed={marking.flipped ?? []} small signature={keySignature} labelSize={15} onlyChanged={marking.kind === 'change'} fit />
        </g>
      </>
    )
  }

  return (
    <>
      {when}
      {linesOf(marking).map((line, i) => (
        <text key={i} x={0} y={top + i * LINE + TEXT_SIZE - 3} fontSize={TEXT_SIZE}>{line}</text>
      ))}
    </>
  )
}

/** Where the engraver left room for a group of markings: which page, and the top left corner there. */
interface Anchor {
  page: number
  x: number
  y: number
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The marked part as notation, on pages, to read through, to lay out and to
 * print or save as a PDF. Pedal settings are drawn as diagrams and lever
 * settings as a little staff; each can be dragged to where it should stand,
 * resized, shown in letters, or left out. The engraving is done by
 * OpenSheetMusicDisplay, which is fetched only when a part is first viewed.
 */
function ScoreViewer({ view, partCount, onClose, onDownload }: ScoreViewerProps) {
  const { xml, title, harpPart, markings, tuning, fileName } = view
  const sheets = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const display = useRef<OpenSheetMusicDisplay | null>(null)
  const [state, setState] = useState<'working' | 'ready' | 'failed'>('working')
  /** The height of a staff on the printed page, in millimetres. */
  const [staff, setStaff] = useState(STAFF_MM)
  const [harpOnly, setHarpOnly] = useState(partCount > 1)
  /** For each engraved page, the place in it where the markings are drawn. */
  const [pages, setPages] = useState<SVGGElement[]>([])
  const [anchors, setAnchors] = useState<Array<Anchor | null>>([])
  /** On each page, how far to the right each system of staves runs: a marking is kept within its own. */
  const [systems, setSystems] = useState<Array<Array<{ top: number; bottom: number; right: number }>>>([])
  const [layout, setLayout] = useState<PartLayout>(() => (markings.length > 0 ? readLayout(fileName, markings.length, Boolean(tuning)) : emptyLayout(0)))
  const [selected, setSelected] = useState<number | null>(null)
  /** The size of each marking as it is drawn (before it is scaled), measured on the page. */
  const [boxes, setBoxes] = useState<Record<number, Box>>({})
  const [keySignature, setKeySignature] = useKeySignature()
  const isLever = Boolean(tuning)
  const zoom = staff / STAFF_MM

  useEffect(() => {
    if (markings.length > 0) saveLayout(fileName, layout)
  }, [layout, fileName, markings.length])

  // What the layout was before each thing done to it, so that a slip of the hand can be taken back
  const now = useRef(layout)
  useEffect(() => {
    now.current = layout
  }, [layout])
  const past = useRef<PartLayout[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const remember = useCallback(() => {
    if (past.current[past.current.length - 1] === now.current) return
    past.current.push(now.current)
    if (past.current.length > 200) past.current.shift()
    setCanUndo(true)
  }, [])
  const undo = useCallback(() => {
    const before = past.current.pop()
    if (before) setLayout(before)
    setCanUndo(past.current.length > 0)
  }, [])

  // ---- The markings as they are shown: changes close together are one drawing. Which they are
  // depends on how each is shown, not on where it has been dragged to.
  const changesAs = layout.changesAs
  const shapeKey = `${changesAs}|${Object.entries(layout.items).map(([id, item]) => `${id}:${item.form ?? ''}:${item.hidden ? 1 : 0}`).join(',')}`
  const shown = useMemo(() => shownMarkings(markings, layout), [markings, shapeKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map<number, ShownMarking>(shown.map(marking => [marking.id, marking])), [shown])

  // ---- The file as the engraver sees it: room left where each marking will be drawn
  const groupsNow = groupMarkings(shown)
  const groupsKey = JSON.stringify(groupsNow)
  const groups = useMemo(() => groupsNow, [groupsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const viewXml = useMemo(() => {
    if (shown.length === 0) return xml
    return withPlaceholders(xml, shown, groups, group => {
      const rooms = group.map(index => {
        const marking = shown[index]
        const form: MarkForm = marking.kind === 'change' ? changesAs : 'drawing'
        return roomFor(marking, drawable(marking, tuning) ? form : 'letters', tuning)
      })
      // A setting is wide and stands at the head of a passage: room is kept for it. A change stands at its note.
      const wide = group.some(index => shown[index].kind !== 'change')
      return {
        lines: Math.ceil(rooms.reduce((sum, room) => sum + room.height, 0) / LINE),
        letters: wide ? Math.ceil(Math.max(...rooms.map(room => room.width)) / 10) : 1
      }
    })
  }, [xml, shown, groups, changesAs, tuning])

  // Engrave the file once; what is shown of it and how large can then change without reading it again
  useEffect(() => {
    let gone = false
    setState('working')
    setPages([])
    setAnchors([])
    ;(async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay')
        if (gone || !sheets.current) return
        sheets.current.innerHTML = ''
        const osmd = new OpenSheetMusicDisplay(sheets.current, {
          backend: 'svg',
          autoResize: false,
          pageFormat: 'A4_P',
          pageBackgroundColor: '#FFFFFF',
          drawTitle: true,
          drawPartNames: true,
          drawMeasureNumbers: true,
          // A file that says nothing of beams gets them by the beat; one that does is drawn as it says
          autoBeam: !xml.includes('<beam')
        })
        // Words in the part use the app's own typeface, whose accidentals are drawn to be read at this size.
        // The engraver measures words to place them, so the faces must be in before it starts.
        osmd.EngravingRules.DefaultFontFamily = SCORE_FONT
        await Promise.all(
          ['400', '700'].map(weight => document.fonts.load(`${weight} 20px '${SCORE_FONT}'`, 'A♭♮♯')).map(wait => wait.catch(() => null))
        )
        await osmd.load(viewXml)
        if (gone) return
        display.current = osmd
        setState('ready')
      } catch {
        if (!gone) setState('failed')
      }
    })()
    return () => {
      gone = true
      display.current = null
    }
  }, [xml, viewXml])

  useEffect(() => {
    const osmd = display.current
    const el = sheets.current
    if (state !== 'ready' || !osmd || !el) return
    try {
      osmd.Sheet.Instruments.forEach((instrument, index) => {
        instrument.Visible = !harpOnly || index === harpPart
      })
      // One instrument needs no name beside its staves
      osmd.setOptions({ drawPartNames: partCount > 1 && !harpOnly })
      osmd.zoom = zoom
      el.style.width = `${SHEET_WIDTH}px`
      const drawn: SVGGElement[] = []
      const found: Array<Anchor | null> = groups.map(() => null)
      const ends: Array<Array<{ top: number; bottom: number; right: number }>> = []
      try {
        osmd.render()
        // The words standing in for each marking say where it belongs; then they go
        el.querySelectorAll('svg').forEach((svg, page) => {
          // A layer of our own on each page: the engraver empties its pages when it draws again, and must not empty ours
          const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g')
          layer.setAttribute('class', 'score-marks')
          drawn.push(layer)
          const inPage = svg.getScreenCTM()?.inverse()
          // The staves of the page, gathered into systems by where they stand: each system's right-hand end
          const onPage: Array<{ top: number; bottom: number; right: number }> = []
          for (const stave of Array.from(svg.querySelectorAll<SVGGraphicsElement>('.vf-stave'))) {
            const own = stave.getScreenCTM()
            if (!inPage || !own) continue
            const size = stave.getBBox()
            const from = new DOMPoint(size.x, size.y).matrixTransform(inPage.multiply(own))
            const to = new DOMPoint(size.x + size.width, size.y + size.height).matrixTransform(inPage.multiply(own))
            const system = onPage.find(other => from.y <= other.bottom + 110 * zoom && to.y >= other.top - 110 * zoom)
            if (system) Object.assign(system, { top: Math.min(system.top, from.y), bottom: Math.max(system.bottom, to.y), right: Math.max(system.right, to.x) })
            else onPage.push({ top: from.y, bottom: to.y, right: to.x })
          }
          ends[page] = onPage
          for (const text of Array.from(svg.querySelectorAll('text'))) {
            const here = groupsIn(text.textContent ?? '')
            if (here.length === 0) continue
            const own = text.getScreenCTM()
            if (inPage && own) {
              const size = text.getBBox()
              const corner = new DOMPoint(size.x, size.y).matrixTransform(inPage.multiply(own))
              for (const group of here) {
                if (group >= found.length) continue
                const before = found[group]
                found[group] = before && before.page === page
                  ? { page, x: Math.min(before.x, corner.x), y: Math.min(before.y, corner.y) }
                  : before ?? { page, x: corner.x, y: corner.y }
              }
            }
            text.remove()
          }
          svg.appendChild(layer)
        })
      } finally {
        // Drawn to a fixed width; shown at whatever width the window has
        el.style.width = ''
      }
      setPages(drawn)
      setAnchors(found)
      setSystems(ends)
    } catch {
      setState('failed')
    }
  }, [state, zoom, harpOnly, harpPart, partCount, groups])

  // ---- Where each marking stands
  const formFor = useCallback(
    (id: number): MarkForm => {
      const marking = byId.get(id)
      return marking && drawable(marking, tuning) ? formOf(marking, layout, id) : 'letters'
    },
    [byId, layout, tuning]
  )
  const scaleFor = (id: number): number =>
    (layout.items[id]?.scale ?? 1) * (formFor(id) === 'drawing' ? layout.size : 1) * zoom

  const placed = useMemo(() => {
    const list: Array<{ index: number; marking: ShownMarking; page: number; x: number; y: number }> = []
    const sizeOf = (marking: ShownMarking) => {
      const form = formFor(marking.id)
      // As measured once it is drawn; a guess until then
      const drawn = boxes[marking.id]
      const room = drawn ? { width: drawn.x + drawn.width, height: drawn.y + drawn.height } : roomFor(marking, form, tuning)
      const scale = (form === 'drawing' ? layout.size : 1) * zoom
      return { width: room.width * scale, height: room.height * scale }
    }

    // The engraver sets each marking clear of the notes above it, so their heights wander. An engraver
    // of harp music puts the markings under one staff on one line: the lowest that any of them needs.
    const numbers = groups.map((_, number) => number).filter(number => anchors[number])
    numbers.sort((a, b) => anchors[a]!.page - anchors[b]!.page || anchors[a]!.y - anchors[b]!.y)
    const rows: number[][] = []
    for (const number of numbers) {
      const row = rows[rows.length - 1]
      const last = row ? anchors[row[row.length - 1]]! : null
      if (row && last && last.page === anchors[number]!.page && anchors[number]!.y - last.y <= ROW_GAP * zoom) row.push(number)
      else rows.push([number])
    }

    const widthOf = (number: number) => Math.max(...groups[number].map(position => shown[position]).filter(Boolean).map(marking => sizeOf(marking).width), 1)
    for (const row of rows) {
      // The engraver also sets a marking under its neighbour where the two would touch. That is not a height the
      // notes asked for, so it does not set the line: such a marking is brought up beside its neighbour instead.
      const pushed = (number: number) => row.some(other => {
        const [mine, theirs] = [anchors[number]!, anchors[other]!]
        return other !== number && theirs.y < mine.y - 8 * zoom && mine.x >= theirs.x && mine.x < theirs.x + widthOf(other) + 12 * zoom
      })
      const free = row.filter(number => !pushed(number))
      const line = Math.max(...(free.length > 0 ? free : row).map(number => anchors[number]!.y))
      const taken: Array<{ left: number; right: number; bottom: number }> = []
      for (const number of [...row].sort((a, b) => anchors[a]!.x - anchors[b]!.x)) {
        const anchor = anchors[number]!
        const members = groups[number].map(position => shown[position]).filter(Boolean)
        const sizes = members.map(sizeOf)
        const width = Math.max(...sizes.map(size => size.width), 1)
        // The end of the system this marking belongs to: it does not hang over the last barline into the margin
        const system = (systems[anchor.page] ?? []).filter(found => anchor.y >= found.top - 60 * zoom && anchor.y <= found.bottom + 90 * zoom)
        const end = system.length > 0 ? Math.max(...system.map(found => found.right)) : Infinity
        // Where one would run into its neighbour on the line, it moves along a little to stand beside it,
        // as an engraver would set two changes on neighbouring notes; if that is too far from its note, it goes under
        let top = line
        let left = Math.max(0, Math.min(anchor.x, end - width))
        for (const other of taken) {
          if (left >= other.right + 6 * zoom || left + width <= other.left || top >= other.bottom + 4 * zoom) continue
          const along = other.right + 8 * zoom - left
          if (left + along - anchor.x <= NUDGE * zoom && left + along + width <= end) left += along
          else top = other.bottom + 4 * zoom
        }
        let down = 0
        members.forEach((marking, i) => {
          const item = layout.items[marking.id] ?? NO_MOVE
          list.push({ index: marking.id, marking, page: anchor.page, x: left + item.dx * zoom, y: top + down + item.dy * zoom })
          down += sizes[i].height + 4 * zoom
        })
        taken.push({ left, right: left + width, bottom: top + down - 4 * zoom })
      }
    }
    return list
  }, [groups, anchors, systems, layout.items, layout.size, zoom, shown, formFor, tuning, boxes])

  const change = useCallback((index: number, values: Partial<MarkLayout>) => {
    setLayout(current => ({ ...current, items: { ...current.items, [index]: { ...NO_MOVE, ...current.items[index], ...values } } }))
  }, [])

  // Each marking is measured as it is drawn: for the frame round it, and to keep neighbours apart.
  // Its size does not depend on where it has been dragged to.
  const contents = useRef(new Map<number, SVGGElement>())
  const drawnCount = placed.length
  useLayoutEffect(() => {
    const next: Record<number, Box> = {}
    contents.current.forEach((el, id) => {
      const size = el.getBBox()
      const round = (n: number) => Math.round(n * 10) / 10
      next[id] = { x: round(size.x), y: round(size.y), width: round(size.width), height: round(size.height) }
    })
    setBoxes(before => (JSON.stringify(before) === JSON.stringify(next) ? before : next))
  }, [drawnCount, shapeKey, keySignature, pages])
  const box = selected === null ? null : boxes[selected] ?? null

  /** Drag a marking to move it, or its corner to resize it. */
  const startDrag = (e: ReactPointerEvent<SVGElement>, index: number, what: 'move' | 'size') => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setSelected(index)
    const svg = e.currentTarget.ownerSVGElement
    if (!svg) return
    // Pixels on the screen to units of the page
    const toPage = svg.viewBox.baseVal.width / svg.getBoundingClientRect().width
    const start = { x: e.clientX, y: e.clientY, item: layout.items[index] ?? NO_MOVE }
    const marking = byId.get(index)
    if (!marking) return
    const width = Math.max(20, (box?.width ?? roomFor(marking, formFor(index), tuning).width) * scaleFor(index))
    let begun = false
    const move = (event: PointerEvent) => {
      if (!begun) remember()
      begun = true
      const dx = (event.clientX - start.x) * toPage
      const dy = (event.clientY - start.y) * toPage
      if (what === 'move') change(index, { dx: start.item.dx + dx / zoom, dy: start.item.dy + dy / zoom })
      else change(index, { scale: Math.min(4, Math.max(0.4, start.item.scale * (width + dx) / width)) })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  /** Leave a marking out of the page: all of it, where several changes are drawn as one. */
  const hide = (index: number) => {
    remember()
    for (const member of byId.get(index)?.members ?? [index]) change(member, { hidden: true })
    setSelected(null)
  }

  const onMarkKey = (e: ReactKeyboardEvent, index: number) => {
    const item = layout.items[index] ?? NO_MOVE
    const step = e.shiftKey ? 10 : 1
    const moves: Record<string, Partial<MarkLayout>> = {
      ArrowLeft: { dx: item.dx - step },
      ArrowRight: { dx: item.dx + step },
      ArrowUp: { dy: item.dy - step },
      ArrowDown: { dy: item.dy + step }
    }
    if (moves[e.key]) {
      e.preventDefault()
      remember()
      change(index, moves[e.key])
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      hide(index)
    }
  }

  // While the viewer is open, printing prints the part and nothing else: the engraved pages carry their own margins
  const chosen = useRef(selected)
  useEffect(() => {
    chosen.current = selected
  }, [selected])
  useEffect(() => {
    document.body.classList.add('viewing-score')
    const sheet = document.createElement('style')
    sheet.textContent = '@page { size: A4 portrait; margin: 0; }'
    document.head.appendChild(sheet)
    // Escape lets go of a chosen marking first, then closes the viewer
    // It hears the keyboard before the rest of the app, which has an undo of its own for the harp
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.stopPropagation()
        undo()
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        if (chosen.current !== null) setSelected(null)
        else onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.body.classList.remove('viewing-score')
      sheet.remove()
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [onClose, undo])

  // The keyboard goes into the viewer when it opens, and back to where it was when it closes
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current?.focus()
    return () => before?.focus?.()
  }, [])

  const print = () => {
    // Nothing of the editing shows on paper
    flushSync(() => setSelected(null))
    window.print()
  }

  const hidden = markings.filter((_, index) => layout.items[index]?.hidden).length
  const moved = Object.keys(layout.items).length > 0 || layout.size !== 1
  const drawing = isLever ? 'Staves' : 'Diagrams'
  const current = selected === null ? null : byId.get(selected) ?? null
  const currentItem = selected === null ? NO_MOVE : layout.items[selected] ?? NO_MOVE
  const nameOf = (marking: ViewedMarking): string => {
    const what = marking.playAs
      ? `Note to the player (${linesOf(marking).join(' ')})`
      : marking.kind === 'heading'
        ? 'Opening lever setting'
        : marking.kind === 'setting' ? 'Pedal setting' : `${isLever ? 'Lever' : 'Pedal'} change (${linesOf(marking).join(' ')})`
    const when = marking.when?.replace(/:$/, '') ?? ''
    return `${what}${marking.where ? `, ${marking.where}` : ''}${when && !marking.where?.includes(when) ? `, ${when}` : ''}`
  }
  const resize = (by: number) => {
    remember()
    if (selected === null) setLayout(was => ({ ...was, size: Math.min(2.5, Math.max(0.5, Math.round((was.size + by) * 10) / 10)) }))
    else change(selected, { scale: Math.min(4, Math.max(0.4, Math.round((currentItem.scale + by) * 10) / 10)) })
  }

  return createPortal(
    <div className="score-viewer" role="dialog" aria-modal="true" aria-label={`${title}: marked part`} tabIndex={-1} ref={dialog}>
      <header className="score-viewer-bar">
        <strong className="score-viewer-title">{title}</strong>
        <span className="muted" role="status">
          {state === 'working' ? 'Engraving the part…' : state === 'failed' ? '' : `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`}
        </span>
        <div className="score-viewer-actions">
          {partCount > 1 && (
            <label className="check" title="Show the harp alone, as the harpist's part, or the whole score">
              <input type="checkbox" checked={harpOnly} onChange={e => setHarpOnly(e.target.checked)} />
              Harp part only
            </label>
          )}
          <div className="score-viewer-size" role="group" aria-label="Staff size on the printed page">
            <button className="btn btn-sm btn-ghost" onClick={() => setStaff(s => Math.max(STAFF_SIZES.least, s - STAFF_SIZES.step))} aria-label="Smaller staff" title="Smaller music: more on each page" disabled={state !== 'ready' || staff <= STAFF_SIZES.least}>−</button>
            <span title="The height of a staff on A4 paper. 7 mm is usual for a part.">{staff.toFixed(1).replace('.0', '')} mm staff</span>
            <button className="btn btn-sm btn-ghost" onClick={() => setStaff(s => Math.min(STAFF_SIZES.most, s + STAFF_SIZES.step))} aria-label="Larger staff" title="Larger music: less on each page" disabled={state !== 'ready' || staff >= STAFF_SIZES.most}>+</button>
          </div>
          <button className="btn btn-sm btn-primary" onClick={print} disabled={state !== 'ready'} title="Print the pages, or choose “Save as PDF” in the print window">
            Print or save as PDF
          </button>
          <button className="btn btn-sm" onClick={onDownload} title="Save the marked part as a MusicXML file, to open in your notation program">Download MusicXML</button>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>Close</button>
        </div>
      </header>

      {state === 'ready' && markings.length > 0 && (
        <div className="score-viewer-tools" role="toolbar" aria-label={current ? 'The chosen marking' : 'The markings'}>
          {current && selected !== null ? (
            <>
              <strong className="score-viewer-chosen note-text">{nameOf(current)}</strong>
              {drawable(current, tuning) && (
                <div className="segmented" role="group" aria-label="Shown as">
                  {(['drawing', 'letters'] as const).map(form => (
                    <button key={form} aria-pressed={formFor(selected) === form} className={formFor(selected) === form ? 'is-active' : ''} onClick={() => { remember(); change(selected, { form }) }}>
                      {form === 'drawing' ? (isLever ? 'Staff' : 'Diagram') : 'Letters'}
                    </button>
                  ))}
                </div>
              )}
              <div className="score-viewer-size" role="group" aria-label="Size of this marking">
                <button className="btn btn-sm btn-ghost" onClick={() => resize(-0.1)} aria-label="Smaller">−</button>
                <span>{Math.round(currentItem.scale * 100)}%</span>
                <button className="btn btn-sm btn-ghost" onClick={() => resize(0.1)} aria-label="Larger">+</button>
              </div>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => hide(selected)}
                title="Leave this marking out of the page (Delete)"
              >
                Hide
              </button>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  remember()
                  setLayout(was => {
                    const items = { ...was.items }
                    delete items[selected]
                    return { ...was, items }
                  })
                }}
                disabled={!layout.items[selected]}
                title="Back to where the engraver put it, at its usual size"
              >
                Reset
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setSelected(null)}>Done</button>
            </>
          ) : (
            <>
              <span className="label">Changes as</span>
              <div className="segmented" role="group" aria-label={`Show ${isLever ? 'lever' : 'pedal'} changes as`}>
                {(['letters', 'drawing'] as const).map(form => (
                  <button key={form} aria-pressed={layout.changesAs === form} className={layout.changesAs === form ? 'is-active' : ''} onClick={() => { remember(); setLayout(was => ({ ...was, changesAs: form })) }}>
                    {form === 'drawing' ? drawing : 'Letters'}
                  </button>
                ))}
              </div>
              <div className="score-viewer-size" role="group" aria-label={`Size of the ${drawing.toLowerCase()}`}>
                <button className="btn btn-sm btn-ghost" onClick={() => resize(-0.1)} aria-label={`Smaller ${drawing.toLowerCase()}`} disabled={layout.size <= 0.5}>−</button>
                <span>{drawing} {Math.round(layout.size * 100)}%</span>
                <button className="btn btn-sm btn-ghost" onClick={() => resize(0.1)} aria-label={`Larger ${drawing.toLowerCase()}`} disabled={layout.size >= 2.5}>+</button>
              </div>
              {isLever && (
                <label className="check" title="Write the lever staves with a key signature, so that only the strings set apart from it are written">
                  <input type="checkbox" checked={keySignature} onChange={e => setKeySignature(e.target.checked)} />
                  Key signature
                </label>
              )}
              {hidden > 0 && (
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    remember()
                    setLayout(was => ({
                      ...was,
                      items: Object.fromEntries(Object.entries(was.items).map(([index, item]) => [index, { ...item, hidden: false }]))
                    }))
                  }}
                >
                  Show {hidden} hidden
                </button>
              )}
              <button className="btn btn-sm btn-ghost" onClick={() => { remember(); setLayout(was => ({ ...emptyLayout(markings.length, isLever), changesAs: was.changesAs })) }} disabled={!moved} title="Put every marking back where the engraver set it, at its usual size">
                Reset layout
              </button>
              <button className="btn btn-sm btn-ghost" onClick={undo} disabled={!canUndo} title="Take back the last thing done to the layout (Ctrl+Z)">Undo</button>
              <span className="muted score-viewer-hint">Drag a marking to place it; drag its corner to resize it. Arrow keys nudge.</span>
            </>
          )}
        </div>
      )}

      {state === 'failed' && (
        <p className="callout callout-bad score-viewer-note" role="alert">
          This part could not be drawn here. The marked file itself is fine: download it and open it in your notation program.
        </p>
      )}
      {state === 'ready' && (
        <p className="score-viewer-note muted">
          The notes are engraved here in the browser, so spacing will differ from your notation program; the page prints as you see it.
        </p>
      )}

      <div className="score-viewer-pages" onPointerDown={() => setSelected(null)}>
        <div className="score-viewer-sheets" ref={sheets} />
      </div>

      {pages.map((layer, page) => createPortal(
        <>
          {placed.filter(item => item.page === page && !layout.items[item.index]?.hidden).map(({ index, marking, x, y }) => {
            const form = formFor(index)
            const scale = scaleFor(index)
            const room = roomFor(marking, form, tuning)
            const frame = boxes[index] ?? { x: 0, y: 0, width: room.width, height: room.height }
            const handle = 14 / scale
            return (
              <g
                key={index}
                className={`score-mark ${selected === index ? 'is-selected' : ''}`}
                transform={`translate(${x} ${y}) scale(${scale})`}
                tabIndex={0}
                role="button"
                aria-label={`${nameOf(marking)}. Drag to move, or use the arrow keys.`}
                aria-pressed={selected === index}
                onPointerDown={e => startDrag(e, index, 'move')}
                onFocus={() => setSelected(index)}
                onKeyDown={e => onMarkKey(e, index)}
              >
                <rect className="score-mark-hit score-mark-ui" x={frame.x - 5} y={frame.y - 5} width={frame.width + 10} height={frame.height + 10} rx={3 / scale} />
                <g ref={el => {
                  if (el) contents.current.set(index, el)
                  else contents.current.delete(index)
                }}>
                  <MarkContent marking={marking} form={form} tuning={tuning} keySignature={keySignature} />
                </g>
                {selected === index && (
                  <rect
                    className="score-mark-handle score-mark-ui"
                    x={frame.x + frame.width + 5 - handle / 2}
                    y={frame.y + frame.height + 5 - handle / 2}
                    width={handle}
                    height={handle}
                    onPointerDown={e => startDrag(e, index, 'size')}
                  >
                    <title>Drag to resize</title>
                  </rect>
                )}
              </g>
            )
          })}
        </>,
        layer,
        `page-${page}`
      ))}
    </div>,
    document.body
  )
}

export default ScoreViewer
