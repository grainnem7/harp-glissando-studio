import { useEffect, useRef } from 'react'
import { SuggestedSheet } from '../components/ScorePanel'
import { SheetRow } from '../score/sheet'
import { ordinal } from '../score/types'

interface SheetProps {
  sheet: SuggestedSheet
  onClose: () => void
}

/** Changes wanted at the same place are one line of the sheet: the left foot's, and the right foot's. */
function lines(rows: SheetRow[]) {
  const list: Array<{ bar: string; pass?: number; beat: number; left: string[]; right: string[]; levers: string[]; time: SheetRow['time'] }> = []
  for (const row of rows) {
    let line = list[list.length - 1]
    if (!line || line.bar !== row.bar || line.beat !== row.beat || line.pass !== row.pass) {
      line = { bar: row.bar, pass: row.pass, beat: row.beat, left: [], right: [], levers: [], time: '' }
      list.push(line)
    }
    if (row.foot === 'left') line.left.push(row.change)
    else if (row.foot === 'right') line.right.push(row.change)
    else line.levers.push(row.change)
    // The line says the worst of what is on it
    if (row.time === 'no time' || (row.time === 'hurried' && line.time === '')) line.time = row.time
  }
  return list
}

/**
 * The sheet that goes with a marked part that has no changes written in: the
 * pedal changes, or the lever changes, that the check suggests, each at its
 * bar and beat. Shown as a page, and printed as one.
 */
function Sheet({ sheet, onClose }: SheetProps) {
  const close = useRef<HTMLButtonElement>(null)
  const isPedal = sheet.kind === 'pedal'
  const name = isPedal ? 'Suggested pedalling' : 'Suggested lever changes'
  const list = lines(sheet.rows)

  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="s-sheet" role="dialog" aria-modal="true" aria-label={name}>
      <div className="s-sheet-bar">
        <b>{name}</b>
        <span className="s-space" />
        <button className="s-btn is-solid" onClick={() => window.print()}>Print or save as PDF</button>
        <button className="s-btn" ref={close} onClick={onClose}>Close</button>
      </div>

      <div className="s-sheet-page">
        <h1>{sheet.title}</h1>
        <h2>{name}</h2>
        {sheet.opening && <p className="s-sheet-opening">{sheet.opening.split('\n').map((line, i) => <span key={i}>{line}</span>)}</p>}
        <p className="s-sheet-note">
          {isPedal
            ? 'These go with the part marked without pedal changes. Each change is given at the note that first needs it; the opening setting is in the part.'
            : 'These go with the part marked without lever changes. Each change is given where the left hand can make it; the tuning and the levers that start up are in the part.'}
        </p>

        {list.length === 0 ? (
          <p className="s-sheet-none">{isPedal ? 'No pedal moves after the opening setting.' : 'No lever moves after the start.'}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Bar</th>
                <th>Beat</th>
                {isPedal ? <><th>Left foot</th><th>Right foot</th></> : <th>Lever</th>}
                <th aria-label="Time" />
              </tr>
            </thead>
            <tbody>
              {list.map((line, i) => (
                <tr key={i}>
                  <td>{line.bar}{line.pass ? `, ${ordinal(line.pass)} time` : ''}</td>
                  <td>{line.beat}</td>
                  {isPedal
                    ? <><td className="is-change">{line.left.join(' ')}</td><td className="is-change">{line.right.join(' ')}</td></>
                    : <td className="is-change">{line.levers.join(' ')}</td>}
                  <td className="is-time">{line.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="s-sheet-foot">Made with Harp Lab</p>
      </div>
    </div>
  )
}

export default Sheet
