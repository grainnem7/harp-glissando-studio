import './print.css'
import PedalGlyph from './PedalGlyph'
import { LeverStaff } from './Staff'
import { useKeySignature } from '../hooks/useKeySignature'
import { leverPicture, leversUp, nameLeverSetting } from '../theory/leverPicture'
import { HarpMode, LeverHarpString } from '../types'
import { Piece } from '../state/piece'
import {
  LEFT_FOOT,
  PedalChange,
  nameSetting,
  RIGHT_FOOT,
  noteName,
  pedalChanges,
  settingToText,
  soundingSet,
  spellPitchClass
} from '../theory/harp'
import { leverChanges, matchTuning } from '../theory/levers'

interface PrintChartProps {
  piece: Piece
  mode: HarpMode
  leverStrings: LeverHarpString[]
}

/** Where a setting is: its bar or mark, a rehearsal mark in its box as in a score, or its number in the piece. */
function Label({ label, index }: { label: string; index: number }) {
  const text = label.trim()
  if (/^[A-Z]{1,2}\d?$/.test(text)) return <span className="print-mark">{text}</span>
  return <>{text || (index === 0 ? 'Start' : `Setting ${index + 1}`)}</>
}

/** What each foot moves, as it is said on the screen: "Left foot: D♮ C♯ · Right foot: A♯". */
const byFoot = (changes: PedalChange[]): string =>
  ([['Left foot', LEFT_FOOT], ['Right foot', RIGHT_FOOT]] as const)
    .map(([foot, letters]) => {
      const moved = letters.filter(letter => changes.some(change => change.letter === letter))
      return moved.length > 0 ? `${foot}: ${moved.map(letter => noteName(letter, changes.find(change => change.letter === letter)!.to, true)).join(' ')}` : ''
    })
    .filter(Boolean)
    .join(' · ')

/**
 * The chart laid out for paper. Hidden on screen; when the page is printed
 * (or saved as a PDF) it is the only thing that appears.
 */
function PrintChart({ piece, mode, leverStrings }: PrintChartProps) {
  const title = piece.title || 'Untitled piece'
  const tuning = piece.leverTuning

  const [keySignature] = useKeySignature()
  const setAs = (levers: boolean[]) => leverStrings.map((s, i) => ({ ...s, leverEngaged: Boolean(levers[i]) }))

  return (
    <div className="print-chart" aria-hidden="true">
      <header className="print-head">
        <h1 className="note-text">{title}</h1>
        <p>
          {mode === 'pedal'
            ? 'Pedal chart'
            : `Lever chart · harp tuned in ${matchTuning(tuning)?.name.replace(' major', '') ?? 'its own way'}`}
        </p>
      </header>

      {mode === 'pedal' ? (
        <ol className="print-steps is-pedal">
          {piece.pedalSteps.map((step, i) => {
            const changes = i === 0 ? [] : pedalChanges(piece.pedalSteps[i - 1].pedals, step.pedals)
            return (
              <li key={step.id} className="print-step">
                <div className="print-label"><Label label={step.label} index={i} /></div>
                <div className="print-setting">
                  {/* The pedals that move here are drawn heavier: on paper that is the mark of a change */}
                  <PedalGlyph setting={step.pedals} unit={12} highlight={changes.map(change => change.letter)} />
                  <span className="note-text print-text">{settingToText(step.pedals)}</span>
                </div>
                <div className="print-detail">
                  {step.name
                    ? (i === 0 || piece.pedalSteps[i - 1].name !== step.name) && <span className="note-text print-name">{step.name}</span>
                    : i === 0 && nameSetting(step.pedals) && <span className="note-text print-name">{nameSetting(step.pedals)}</span>}
                  {i > 0 && <span className="note-text">{changes.length === 0 ? 'No pedal moves' : byFoot(changes)}</span>}
                  {/* The notes asked for, where the setting gives them: a question left unanswered is not for the page */}
                  {step.notes.length > 0 && !step.name && step.notes.every(pc => soundingSet(step.pedals).includes(pc)) && (
                    <span className="note-text">
                      {step.gliss ? 'Glissando' : 'Notes'}: {step.spelled?.trim() || step.notes.map(pc => spellPitchClass(pc, step.pedals)).join(' ')}
                    </span>
                  )}
                  {step.gliss && step.name && <span className="note-text">Glissando</span>}
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <>
          <ol className="print-steps is-lever">
            {piece.leverSteps.map((step, i) => {
              const set = setAs(step.levers)
              const previous = i === 0 ? null : piece.leverSteps[i - 1]
              const summary = previous ? leverChanges(leverStrings, previous.levers, step.levers) : null
              const changed = previous ? set.filter((_, index) => Boolean(previous.levers[index]) !== Boolean(step.levers[index])) : []
              const up = leversUp(step.levers)
              return (
                <li key={step.id} className="print-step">
                  <div className="print-label"><Label label={step.label} index={i} /></div>
                  <div className="print-setting">
                    <span className="note-text print-text">{step.name ?? nameLeverSetting(set, tuning, step.key).replace(', but ', ', with ')}</span>
                    <span className="note-text print-moves">
                      {summary === null
                        ? (up.length === 0 ? 'Every lever down' : `Levers up: ${up.join(', ')}`)
                        : summary.flips === 0
                          ? 'No lever moves'
                          : summary.changes.map(change => `${change.allOctaves ? `every ${change.letter}` : change.octaves.map(o => `${change.letter}${o}`).join(' ')} ${change.direction}`).join(', ')}
                    </span>
                  </div>
                  <div className="print-stave">
                    <LeverStaff
                      strings={set}
                      small
                      changed={changed.map(s => s.stringIndex)}
                      signature={keySignature}
                      chosenKey={step.key}
                      was={previous ? leverPicture(setAs(previous.levers), previous.key).general : undefined}
                      wrapAt={560}
                      fit
                    />
                  </div>
                </li>
              )
            })}
          </ol>
          {piece.leverSteps.length > 1 && (
            <p className="print-legend">
              <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true"><path d="M1 5L6 1L11 5L6 9Z" fill="none" stroke="#000" strokeWidth="1.6" /></svg>
              a lever that moves here
              <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true"><ellipse cx="6" cy="5" rx="4.6" ry="3.2" fill="none" stroke="#000" strokeWidth="1.6" /></svg>
              a string already set apart from the key
            </p>
          )}
        </>
      )}

      <footer className="print-foot">Made with Harp Lab</footer>
    </div>
  )
}

export default PrintChart
