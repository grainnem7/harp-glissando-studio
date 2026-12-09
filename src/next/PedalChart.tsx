import { memo } from 'react'
import { LEFT_FOOT, Letter, RIGHT_FOOT, Setting, noteName, pedalChanges, settingToText, settingsEqual } from '../theory/harp'
import { PedalStep, StepTiming } from '../state/piece'
import Chart from './Chart'
import { KEYS, PLAIN, feetText, missingNotes, strayNotes, timingWords } from './logic'
import { keySignature } from '../theory/levers'

interface PedalChartProps {
  steps: PedalStep[]
  selected: string
  onSelect: (id: string) => void
  onAdd: (after?: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, by: -1 | 1) => void
  side?: boolean
}

/** What a setting is called: what it was set to by name, or the key its pedals give. */
const calledOf = (step: PedalStep): string => step.name ?? KEYS.find(key => settingsEqual(keySignature(key.fifths), step.pedals))?.major.concat(' major') ?? ''

interface RowProps {
  pedals: Setting
  before: Setting | null
  notes: number[]
  gliss: boolean
  /** What the setting is called, where it has just become that: "A major". */
  called: string
  /** What a checked score found about the time for this change. */
  timing?: StepTiming
}

/**
 * One setting in the chart: the pedal diagram with every pedal's name under
 * its mark, the ones that move there picked out, and what that asks of the
 * feet. Where the chart is a narrow list, only the pedals that move are named.
 */
const PedalRow = memo(function PedalRow({ pedals, before, notes, gliss, called, timing }: RowProps) {
  const changes = before ? pedalChanges(before, pedals) : []
  const feet = feetText(changes)
  const missing = missingNotes(pedals, notes)
  // In a glissando every string is heard: one that is not on its notes is a wrong note
  const stray = gliss && notes.length > 0 && missing.length === 0 ? strayNotes(pedals, notes) : []
  const time = timingWords(timing)
  const tone = time?.tone ?? feet.tone

  const pedal = (letter: Letter) => (
    <span key={letter} className={`s-mini-ped is-${pedals[letter]} ${before && before[letter] !== pedals[letter] ? 'is-new' : ''}`}>
      <i />
      <b>{noteName(letter, pedals[letter], true)}</b>
    </span>
  )

  return (
    <>
      <div className="s-mini" aria-hidden="true">
        {LEFT_FOOT.map(pedal)}
        <span className="s-mini-div" />
        {RIGHT_FOOT.map(pedal)}
      </div>
      <div className="s-row-words">
        {before !== null && changes.length > 0 && (
          <span className="s-news">
            {/* The left foot's, then the right foot's: where there is not room for all on a line they part there */}
            {[LEFT_FOOT, RIGHT_FOOT].map((foot, i) => {
              const moved = changes.filter(change => foot.includes(change.letter))
              return moved.length > 0 && <span key={i}>{moved.map(change => <u key={change.letter}>{noteName(change.letter, change.to, true)}</u>)}</span>
            })}
          </span>
        )}
        {called && <span className="s-news is-key">{called}</span>}
        {missing.length > 0 || stray.length > 0 ? (
          <span className="s-how is-bad" title={missing.length > 0 ? 'Notes wanted here that the harp does not have as it is set' : 'In a glissando every string is heard: these are not among its notes'}>
            <i className="s-pip is-bad" />
            <span className="s-how-text">
              {missing.length > 0
                ? `no ${missing.map(pc => PLAIN[pc]).join(', ')} here`
                : `${stray.map(letter => noteName(letter, pedals[letter], true)).join(', ')} in the gliss.`}
            </span>
          </span>
        ) : (
          <span className="s-how">
            {tone && <i className={`s-pip ${tone === 'is-bad' ? 'is-bad' : ''}`} />}
            <span className="s-how-text">
              {[time?.text, before === null ? '' : feet.text, gliss && notes.length > 0 ? 'gliss.' : ''].filter(Boolean).join(' · ')}
            </span>
          </span>
        )}
      </div>
    </>
  )
})

/** The pedal chart of the piece: every setting in order. Choosing one opens it for work. */
function PedalChart({ steps, ...rest }: PedalChartProps) {
  return (
    <Chart
      caption="Pedal chart"
      next="Next pedal change"
      rows={steps.map((step, i) => {
        const before = i > 0 ? steps[i - 1].pedals : null
        const changes = before ? pedalChanges(before, step.pedals) : []
        return {
          id: step.id,
          label: step.label,
          said: before === null
            ? settingToText(step.pedals)
            : changes.length === 0
              ? 'No pedal moves.'
              : `${changes.map(change => noteName(change.letter, change.to, true)).join(', ')} ${changes.length === 1 ? 'moves' : 'move'}; ${feetText(changes).text}.`,
          // The name is given where the setting arrives at it, not at every setting that stays there
          body: <PedalRow pedals={step.pedals} before={before} notes={step.notes} gliss={Boolean(step.gliss)} called={i > 0 && calledOf(steps[i - 1]) === calledOf(step) ? '' : calledOf(step)} timing={step.timing} />
        }
      })}
      hint={
        <>
          <span className="s-cap">To keep track of the pedals</span>
          <ol>
            <li><span><b>Set the starting notes</b> on the staff, or choose <b>Key, scale or notes</b>.</span></li>
            <li><span>When a note has to change, press <b>Next pedal change</b> and change it there.</span></li>
            <li><span>The chart keeps every setting, and shows what the feet do between them.</span></li>
          </ol>
        </>
      }
      {...rest}
    />
  )
}

export default PedalChart
