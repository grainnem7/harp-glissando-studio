import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface MenuItem {
  text: string
  /** A few words at the far end of the line. */
  note?: string
  onPick: () => void
  disabled?: boolean
  /** Something that takes away: shown in the colour of a warning. */
  bad?: boolean
  /** The one in force now. */
  on?: boolean
  /** A rule above this one. */
  rule?: boolean
}

interface MenuProps {
  /** What the button is called, for a screen reader and as its tip. */
  label: string
  className: string
  items: MenuItem[]
  children: ReactNode
  /** Whether the button can be reached with Tab. */
  tabbable?: boolean
}

/** A button that opens a short list of things to do. */
function Menu({ label, className, items, children, tabbable = true }: MenuProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ left: number; top: number }>({ left: 0, top: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return
    const rect = button.current.getBoundingClientRect()
    const size = menu.current.getBoundingClientRect()
    setAt({
      left: Math.max(8, Math.min(window.innerWidth - size.width - 8, rect.left - 4)),
      top: rect.bottom + size.height + 12 > window.innerHeight ? Math.max(8, rect.top - size.height - 4) : rect.bottom + 4
    })
    menu.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        button.current?.focus()
      } else if (e.type !== 'resize' && (menu.current?.contains(e.target as Node) || button.current?.contains(e.target as Node))) {
        return
      }
      setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close, true)
    window.addEventListener('resize', close)
    document.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <>
      <button
        ref={button}
        className={className}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        tabIndex={tabbable ? 0 : -1}
        onClick={e => {
          e.stopPropagation()
          setOpen(shown => !shown)
        }}
        onKeyDown={e => {
          // Keys for the chart are kept from it; undo and redo still go to the page
          if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
        }}
      >
        {children}
      </button>
      {open && (
        <div
          ref={menu}
          className="s-menu"
          role="menu"
          style={at}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
            e.preventDefault()
            const all = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
            const now = all.indexOf(document.activeElement as HTMLButtonElement)
            all[(now + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus()
          }}
        >
          {items.map((item, i) => (
            <span key={i} style={{ display: 'contents' }}>
              {item.rule && <hr />}
              <button
                role="menuitem"
                className={`${item.bad ? 'is-bad' : ''} ${item.on ? 'is-on' : ''}`}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false)
                  button.current?.focus()
                  item.onPick()
                }}
              >
                {item.text}
                {item.note && <small>{item.note}</small>}
              </button>
            </span>
          ))}
        </div>
      )}
    </>
  )
}

export default Menu
