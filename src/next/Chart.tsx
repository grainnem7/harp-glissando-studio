import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react'
import Menu from './Menu'
import { isMark, placeName } from './logic'

export interface ChartRow {
  id: string
  /** Where in the piece, as written. */
  label: string
  /** The setting in words, for a screen reader. */
  said: string
  body: ReactNode
}

interface ChartProps {
  /** What the chart is: "Pedal chart". */
  caption: string
  rows: ChartRow[]
  selected: string
  onSelect: (id: string) => void
  /** Add a setting at the end, or after the one named. */
  onAdd: (after?: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, by: -1 | 1) => void
  /** What to do first, shown while the chart has only its first setting. */
  hint?: ReactNode
  /** What the button that adds the next setting says: "Next pedal change". */
  next: string
  /** The chart lies down the side of the page, not along the top. */
  side?: boolean
}

/** The place of a setting as the chart writes it: a bar number, a boxed rehearsal mark, or the words given. */
function At({ label, index }: { label: string; index: number }) {
  const text = label.trim()
  const bar = /^bar\s*(\d+)$/i.exec(text)
  if (bar) return <span className="s-at is-bar"><span className="s-at-bar">Bar</span>{bar[1]}</span>
  if (isMark(text)) return <span className="s-at is-mark">{text}</span>
  // A setting need not say where it is: then it goes by its number in the piece, and says that is what the number is
  if (text === '' || /^start$/i.test(text)) {
    return index === 0
      ? <span className="s-at is-start">Start</span>
      : <span className="s-at is-none"><span className="s-at-bar">Setting</span>{index + 1}</span>
  }
  return <span className="s-at" title={text}>{text}</span>
}

const barOf = (label: string): number | null => {
  const found = /(\d+)/.exec(label)
  return found ? Number(found[1]) : null
}

/**
 * The chart of the piece: its settings in order, one of them open. It lies
 * along the top or down the side as the page is laid out; either way it is a
 * single stop for the Tab key, and the arrow keys move through it.
 */
function Chart({ caption, rows, selected, onSelect, onAdd, onRemove, onMove, hint, next, side }: ChartProps) {
  const box = useRef<HTMLDivElement>(null)
  const [wanted, setWanted] = useState('')

  // The setting that is open is kept in sight, and keeps the focus if the chart had it
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('.s-row.is-on')
    if (!row) return
    // With the last setting open, the way to add the next one is in sight too; but the setting itself comes first
    if (row === box.current?.querySelector('.s-row:last-of-type')) box.current.querySelector('.s-next')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (box.current?.contains(document.activeElement) && document.activeElement?.classList.contains('s-row')) row.focus()
  }, [selected, rows.length, side])

  // And it stays in sight when the window changes size
  useEffect(() => {
    let timer = 0
    const onResize = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => box.current?.querySelector<HTMLElement>('.s-row.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  const at = rows.findIndex(row => row.id === selected)

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target as HTMLElement).classList.contains('s-row')) return
    const next = e.key === 'ArrowDown' || e.key === 'ArrowRight'
    const back = e.key === 'ArrowUp' || e.key === 'ArrowLeft'
    if (next || back) {
      e.preventDefault()
      if (e.altKey) onMove(selected, next ? 1 : -1)
      else if (rows[at + (next ? 1 : -1)]) onSelect(rows[at + (next ? 1 : -1)].id)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      onSelect(rows[e.key === 'Home' ? 0 : rows.length - 1].id)
    } else if (e.key === 'Delete' && rows.length > 1) {
      e.preventDefault()
      onRemove(selected)
    }
  }

  /** Open the setting in force at a bar: the last one at or before it. Anything else is looked for in the labels. */
  const go = () => {
    const text = wanted.trim()
    if (!text) return
    let found: ChartRow | undefined
    if (/^\d+$/.test(text)) {
      const bar = Number(text)
      rows.forEach(row => {
        const its = barOf(row.label)
        if (its !== null && its <= bar) found = row
      })
      found ??= rows[0]
    } else {
      found = rows.find(row => row.label.toLowerCase().includes(text.toLowerCase()))
    }
    if (found) {
      onSelect(found.id)
      setWanted('')
    }
  }

  return (
    <nav className="s-chart" aria-label={caption}>
      <div className="s-chart-head">
        <span className="s-cap">{caption}</span>
        <span className="s-count">{rows.length === 1 ? '1 setting' : `${rows.length} settings`}</span>
      </div>

      {rows.length >= 10 && (
        <label className="s-goto">
          <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><circle cx="5.5" cy="5.5" r="4" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M8.6 8.6l3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
          <input
            value={wanted}
            placeholder="Go to bar…"
            aria-label="Go to a bar: opens the setting in force there"
            onChange={e => setWanted(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') go()
            }}
          />
        </label>
      )}

      <div
        className="s-rows"
        ref={box}
        role="listbox"
        aria-label={`${caption}: the settings of the piece, in order`}
        onKeyDown={onKey}
        onWheel={e => {
          // Along the top, the wheel moves the chart sideways
          const el = e.currentTarget
          if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY
        }}
      >
        {rows.map((row, i) => {
          const on = row.id === selected
          const name = placeName(row.label, i)
          return (
            <div
              key={row.id}
              className={`s-row ${on ? 'is-on' : ''}`}
              role="option"
              aria-selected={on}
              aria-label={`Setting ${i + 1} of ${rows.length}, ${name}. ${row.said}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onSelect(row.id)}
            >
              <div className="s-row-top">
                <At label={row.label} index={i} />
                <Menu
                  className="s-more"
                  label={`More for ${name}`}
                  tabbable={false}
                  items={[
                    { text: 'Add a setting after this', onPick: () => onAdd(row.id) },
                    { text: 'Move earlier', disabled: i === 0, onPick: () => onMove(row.id, -1) },
                    { text: 'Move later', disabled: i === rows.length - 1, onPick: () => onMove(row.id, 1) },
                    { text: 'Remove', bad: true, rule: true, disabled: rows.length === 1, onPick: () => onRemove(row.id) }
                  ]}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                    <circle cx="7" cy="2.5" r="1.3" fill="currentColor" />
                    <circle cx="7" cy="7" r="1.3" fill="currentColor" />
                    <circle cx="7" cy="11.5" r="1.3" fill="currentColor" />
                  </svg>
                </Menu>
              </div>
              {row.body}
            </div>
          )
        })}
        {/* The next one is added where it will go: at the end */}
        <button className="s-next" onClick={() => onAdd()} title="Add the next setting: it starts as the last one stands, for you to change">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          {next}
        </button>
        {rows.length === 1 && hint && <div className="s-hint">{hint}</div>}
      </div>
    </nav>
  )
}

export default Chart
