import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import '../components/viewer.css'
import { ReportFinding, ScoreReportGiven } from '../components/ScorePanel'
import { PedalAlternative, PedalWay } from '../score/alternatives'
import { words } from './logic'

/** One family name (the engraver takes no list of them): see viewer.css. */
const SCORE_FONT = 'Harp Lab Score'
/** A staff a little smaller than in a printed part: this is to find one's way about, with the findings beside it. */
const ZOOM = 0.82

const WORD: Record<ReportFinding['severity'], string> = { problem: 'To fix', warning: 'To look at', note: 'Worth knowing' }
const ORDER: Array<ReportFinding['severity']> = ['problem', 'warning', 'note']

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** A place said without its time to the hundredth of a second: "bar 7 (E3 to E♮)". The finding says whether there is time. */
const plain = (where: string): string => where.replace(/ in \d+(?:\.\d+)? s(?=\)|$)/g, '')

/** What is moved: by foot for pedals ("Left foot B♮ · Right foot G♯ A♮"), by the left hand for levers; or that nothing moves. */
const moved = (way: PedalWay, kind: 'pedal' | 'lever'): string => {
  if (kind === 'lever') return way.changes.length > 0 ? `Left hand ${way.changes.map(change => change.name).join(' ')}` : 'No lever moves here'
  const of = (foot: 'left' | 'right') => way.changes.filter(change => change.foot === foot).map(change => change.name).join(' ')
  const [left, right] = [of('left'), of('right')]
  return [left && `Left foot ${left}`, right && `Right foot ${right}`].filter(Boolean).join(' · ') || 'No pedal moves here'
}

/** What another way costs over the whole piece, against the plan as it stands. */
const against = (way: PedalWay, standing: PedalWay, kind: 'pedal' | 'lever'): string => {
  const said: string[] = []
  const more = way.total.changes - standing.total.changes
  said.push(more === 0 ? `as many ${kind} changes in the piece` : `${words(Math.abs(more))} ${more > 0 ? 'more' : 'fewer'} ${kind} ${Math.abs(more) === 1 ? 'change' : 'changes'} in the piece`)
  const worse = way.total.noTime - standing.total.noTime
  if (worse < 0) said.push(`${words(-worse)} fewer with no time`)
  if (worse > 0) said.push(`${words(worse)} more with no time`)
  const rushed = way.total.hurried - standing.total.hurried
  if (rushed < 0) said.push(`${words(-rushed)} fewer hurried`)
  if (rushed > 0) said.push(`${words(rushed)} more hurried`)
  return said.join(', ')
}

/**
 * The file with only the harp's part in it. Nothing else is shown here, and a file whose other parts are shorter
 * or longer than the harp's (which some programs write) would otherwise be drawn only as far as the shortest.
 */
function harpAlone(xml: string, harpPart: number): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) return xml
  const parts = Array.from(doc.getElementsByTagName('part'))
  const harp = parts[harpPart]
  if (!harp || parts.length < 2) return xml
  const id = harp.getAttribute('id')
  for (const part of parts) if (part !== harp) part.parentNode?.removeChild(part)
  for (const listed of Array.from(doc.getElementsByTagName('score-part'))) if (listed.getAttribute('id') !== id) listed.parentNode?.removeChild(listed)
  for (const group of Array.from(doc.getElementsByTagName('part-group'))) group.parentNode?.removeChild(group)
  return new XMLSerializer().serializeToString(doc)
}

/**
 * What the check found, shown on the part itself: the harp's staves as
 * notation, with the pedal or lever changes written in, and every bar that
 * something was found in marked. The findings are listed beside it; choosing
 * one shows where it is, and choosing a marked bar shows what was found there.
 */
function ScoreReport({ xml, harpPart, findings, onPlay, ways }: ScoreReportGiven) {
  const page = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const display = useRef<OpenSheetMusicDisplay | null>(null)
  const [state, setState] = useState<'working' | 'ready' | 'failed'>('working')
  /** Where each bar of the file lies on the page, once it is engraved. */
  const [bars, setBars] = useState<Record<number, Box[]>>({})
  const [width, setWidth] = useState(0)
  /** The finding that is open, and which of its places is shown. */
  const [chosen, setChosen] = useState<{ finding: number; place: number } | null>(null)
  /** The pedal change whose other ways are being looked at: which, and the ways once they are worked out. */
  const [asked, setAsked] = useState<{ step: number; others: PedalAlternative[] | null } | null>(null)
  /** A bar shown on the page because a pedal change in the list was pressed. */
  const [shown, setShown] = useState<number | null>(null)
  // Another plan, another list: what was asked of the old one no longer holds
  useEffect(() => setAsked(null), [ways?.steps.length, ways?.chosen.length, xml])
  const ask = (step: number) => {
    if (asked?.step === step) return setAsked(null)
    setAsked({ step, others: null })
    // Each way is the whole part planned again: the page says it is working before that begins
    window.setTimeout(() => setAsked(now => (now?.step === step && ways ? { step, others: ways.others(step) } : now)), 30)
  }
  useEffect(() => {
    if (shown !== null) sheet.current?.parentElement?.querySelector(`[data-shown="${shown}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [shown])

  // The findings in the order they are listed: what must be fixed first
  const listed = useMemo(
    () => ORDER.flatMap(severity => findings.filter(finding => finding.severity === severity)),
    [findings]
  )
  /** For each bar of the file, the findings that touch it. */
  const marked = useMemo(() => {
    const byBar = new Map<number, number[]>()
    listed.forEach((finding, index) => {
      for (const place of finding.places) {
        for (let bar = place.measure; bar <= (place.until ?? place.measure); bar++) {
          const there = byBar.get(bar) ?? []
          if (!there.includes(index)) byBar.set(bar, [...there, index])
        }
      }
    })
    return byBar
  }, [listed])

  // The page is engraved to the width it has, and again when that changes
  useEffect(() => {
    const el = page.current
    if (!el) return
    let timer = 0
    const watch = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setWidth(Math.round(el.clientWidth)), 160)
    })
    watch.observe(el)
    setWidth(Math.round(el.clientWidth))
    return () => {
      window.clearTimeout(timer)
      watch.disconnect()
    }
  }, [])

  useEffect(() => {
    let gone = false
    setState('working')
    setBars({})
    ;(async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay')
        if (gone || !sheet.current) return
        sheet.current.innerHTML = ''
        const osmd = new OpenSheetMusicDisplay(sheet.current, {
          backend: 'svg',
          autoResize: false,
          pageFormat: 'Endless',
          pageBackgroundColor: '#FFFFFF',
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawLyricist: false,
          drawCredits: false,
          drawPartNames: false,
          drawMeasureNumbers: true,
          autoBeam: !xml.includes('<beam')
        })
        osmd.EngravingRules.DefaultFontFamily = SCORE_FONT
        await Promise.all(
          ['400', '700'].map(weight => document.fonts.load(`${weight} 20px '${SCORE_FONT}'`, 'A♭♮♯')).map(wait => wait.catch(() => null))
        )
        await osmd.load(harpAlone(xml, harpPart))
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
  }, [xml, harpPart])

  useLayoutEffect(() => {
    const osmd = display.current
    const el = sheet.current
    if (state !== 'ready' || !osmd || !el || width === 0) return
    try {
      osmd.zoom = ZOOM
      osmd.render()
      // Where each bar was put: every staff of it, as one box. Ten pixels to a staff space, times the size it is drawn at.
      const unit = 10 * ZOOM
      const found: Record<number, Box[]> = {}
      osmd.GraphicSheet.MeasureList.forEach((staves, index) => {
        const drawn = staves.filter(measure => measure && measure.ParentStaff?.ParentInstrument?.Visible !== false && measure.PositionAndShape)
        if (drawn.length === 0) return
        // A bar is in one system: its staves share their left edge and width
        const left = Math.min(...drawn.map(measure => measure.PositionAndShape.AbsolutePosition.x))
        const right = Math.max(...drawn.map(measure => measure.PositionAndShape.AbsolutePosition.x + measure.PositionAndShape.Size.width))
        const top = Math.min(...drawn.map(measure => measure.PositionAndShape.AbsolutePosition.y))
        const bottom = Math.max(...drawn.map(measure => measure.PositionAndShape.AbsolutePosition.y + 4))
        found[index] = [{ left: left * unit, top: (top - 1.2) * unit, width: (right - left) * unit, height: (bottom - top + 2.4) * unit }]
      })
      setBars(found)
    } catch {
      setState('failed')
    }
  }, [state, width])

  // The place chosen is brought into sight, on the page and in the list
  useEffect(() => {
    if (!chosen) return
    const finding = listed[chosen.finding]
    const bar = finding?.places[chosen.place]?.measure
    sheet.current?.parentElement?.querySelector(`[data-bar="${bar}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    list.current?.querySelector(`[data-finding="${chosen.finding}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [chosen, listed])

  const worst = (indices: number[]): ReportFinding['severity'] =>
    ORDER.find(severity => indices.some(index => listed[index].severity === severity)) ?? 'note'
  /** A press on a marked bar opens what was found there; another press, the next thing found there. */
  const openBar = (bar: number, indices: number[]) => {
    const now = chosen ? indices.indexOf(chosen.finding) : -1
    const finding = indices[(now + 1) % indices.length]
    const place = Math.max(0, listed[finding].places.findIndex(spot => bar >= spot.measure && bar <= (spot.until ?? spot.measure)))
    setChosen({ finding, place })
  }
  const open = chosen ? listed[chosen.finding] : undefined
  const openBars = new Set<number>()
  if (open && chosen) {
    const spot = open.places[chosen.place]
    if (spot) for (let bar = spot.measure; bar <= (spot.until ?? spot.measure); bar++) openBars.add(bar)
  }

  return (
    <div className="s-report">
      <div className="s-report-page" ref={page}>
        {state === 'working' && <p className="s-report-wait" role="status">Drawing the part…</p>}
        {state === 'failed' && <p className="s-report-wait" role="alert">The part could not be drawn as notation. What was found is listed beside.</p>}
        <div className="s-report-sheet">
          <div ref={sheet} aria-hidden="true" />
          {state === 'ready' && [...marked].map(([bar, indices]) => (bars[bar] ?? []).map((box, n) => {
            const severity = worst(indices)
            return (
              <button
                key={`${bar}-${n}`}
                data-bar={bar}
                className={`s-hl is-${severity} ${openBars.has(bar) ? 'is-on' : ''}`}
                style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
                onClick={() => openBar(bar, indices)}
                aria-label={`${WORD[severity]}: ${indices.map(index => listed[index].title).join('; ')}`}
                title={indices.map(index => listed[index].title).join(' · ')}
              >
                <span className="s-hl-tags">{indices.map(index => <i key={index} className={`is-${listed[index].severity}`}>{index + 1}</i>)}</span>
              </button>
            )
          }))}
          {state === 'ready' && shown !== null && (bars[shown] ?? []).map((box, n) => (
            <span key={n} data-shown={shown} className="s-hl-shown" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} />
          ))}
        </div>
      </div>

      <div className="s-findings" ref={list}>
        {listed.length === 0 && <p className="s-findings-none">Nothing here a harpist would object to.</p>}
        {ORDER.map(severity => {
          const these = listed.map((finding, index) => ({ finding, index })).filter(({ finding }) => finding.severity === severity)
          if (these.length === 0) return null
          return (
            <section key={severity}>
              <h3 className="s-cap">{WORD[severity]}</h3>
              {these.map(({ finding, index }) => {
                const on = chosen?.finding === index
                return (
                  <article key={index} data-finding={index} className={`s-finding is-${severity} ${on ? 'is-on' : ''}`}>
                    <button className="s-finding-head" aria-expanded={on} onClick={() => setChosen(on ? null : { finding: index, place: 0 })}>
                      <i className={`s-finding-no is-${severity}`}>{index + 1}</i>
                      <b>{finding.title}</b>
                    </button>
                    <div className="s-finding-places">
                      {finding.places.slice(0, on ? undefined : 4).map((place, n) => (
                        <button
                          key={place.where}
                          className={on && chosen?.place === n ? 'is-on' : ''}
                          onClick={() => setChosen({ finding: index, place: n })}
                          title="Show this place in the part"
                        >
                          {plain(place.where)}
                        </button>
                      ))}
                      {!on && finding.places.length > 4 && <span>and {finding.places.length - 4} more</span>}
                    </div>
                    {on && (
                      <>
                        <p>{finding.message}</p>
                        <button className="s-btn s-finding-hear" onClick={() => onPlay(finding.places[chosen?.place ?? 0].at)} title="Play the part from the bar before this place">
                          <svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true"><path d="M1 1l7 4-7 4z" fill="currentColor" /></svg>
                          Hear it from here
                        </button>
                      </>
                    )}
                  </article>
                )
              })}
            </section>
          )
        })}

        {ways && ways.steps.length > 0 && (
          <section className="s-ways">
            <h3 className="s-cap">{ways.kind === 'pedal' ? 'Pedal changes' : 'Lever changes'}</h3>
            {ways.chosen.map(choice => (
              <p key={choice.text} className="s-ways-chosen">
                Your choice: <b>{choice.text}</b>
                <button onClick={choice.remove} title="Go back to what the check suggests here">Take back</button>
              </p>
            ))}
            {ways.steps.map(({ step, where, measure, way }) => {
              const on = asked?.step === step
              return (
                <article key={step} className={`s-way ${on ? 'is-on' : ''}`}>
                  <button className="s-way-where" onClick={() => setShown(measure)} title="Show this place in the part">{where}</button>
                  <span className="s-way-feet">{moved(way, ways.kind)}</span>
                  {way.time && <span className={`s-way-time ${way.time === 'no time' ? 'is-bad' : ''}`}>{way.time}</span>}
                  <button className="s-way-ask" aria-expanded={on} onClick={() => ask(step)}>{on ? 'Close' : 'Other ways'}</button>
                  {on && (
                    <div className="s-way-others">
                      {asked.others === null && <p>Working them out…</p>}
                      {asked.others?.length === 0 && (
                        <p>
                          {ways.kind === 'pedal'
                            ? 'There is no other way here: each of these notes has only the one string free for it.'
                            : 'There is no other way here: in this tuning no other string can sound these notes.'}
                        </p>
                      )}
                      {asked.others?.map(other => (
                        <div key={other.taken.join()} className="s-way-other">
                          <div>
                            <b>{other.taken.join(', ')}</b>
                            <span>{moved(other, ways.kind)}{other.time ? `, ${other.time}` : ''}</span>
                            <span className="s-way-cost">{against(other, way, ways.kind)}</span>
                          </div>
                          <button className="s-btn is-solid" onClick={() => ways.choose(other.pins)}>Use this</button>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </section>
        )}
      </div>
    </div>
  )
}

export default ScoreReport
