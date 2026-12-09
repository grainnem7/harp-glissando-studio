import { memo } from 'react'
import { LeverStaff } from '../components/Staff'
import { leverPicture, nameLeverSetting } from '../theory/leverPicture'
import { Setting } from '../theory/harp'
import { OpenTuning } from '../theory/levers'
import { LeverHarpString } from '../types'
import { LeverStep, StepTiming } from '../state/piece'
import Chart from './Chart'
import { flipped, leverSentence, some, timingWords } from './logic'

interface LeverChartProps {
  steps: LeverStep[]
  /** The harp's strings as tuned, levers down. */
  strings: LeverHarpString[]
  tuning: OpenTuning
  selected: string
  keySignature: boolean
  onSelect: (id: string) => void
  onAdd: (after?: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, by: -1 | 1) => void
  side?: boolean
}

interface RowProps {
  strings: LeverHarpString[]
  tuning: OpenTuning
  levers: boolean[]
  before: boolean[] | null
  chosenKey?: number
  /** The key chosen for the setting before. */
  keyBefore?: number
  /** What the setting was set to by name, where it has just become that: "D Dorian". */
  called?: string
  keySignature: boolean
  /** What a checked score found about the time for this change. */
  timing?: StepTiming
  /** The chart lies down the side of the page. */
  side?: boolean
}

/** What a lever setting is, or what moves to reach it, in a few words. */
function wordsOf({ strings, tuning, levers, before, chosenKey, called, timing }: Omit<RowProps, 'keySignature' | 'keyBefore' | 'side'>) {
  const set = strings.map((string, index) => ({ ...string, leverEngaged: Boolean(levers[index]) }))
  if (before === null) {
    // The staff beside it says which levers are up: the key signature, and any string apart from it
    return { set, name: called || nameLeverSetting(set, tuning, chosenKey).split(' · ')[0], how: '', tone: '' }
  }
  const said = leverSentence(strings, before, levers)
  const time = timingWords(timing)
  return {
    set,
    name: said.flips === 0 ? 'no change' : said.text,
    how: [time?.text, called, said.flips === 0 ? '' : some(said.flips, 'lever')].filter(Boolean).join(' · '),
    tone: time?.tone ?? said.tone
  }
}

/**
 * One setting in the lever chart, written as a harpist would mark it: the key
 * signature, the strings set apart from it, a diamond for each lever that
 * moves there. Beside it in words, what the hand has to do.
 */
const LeverRow = memo(function LeverRow(props: RowProps) {
  const { set, name, how, tone } = wordsOf(props)
  const moved = props.before ? flipped(props.before, props.levers) : []
  // The key the harp was in before: a note that goes back into it is written string by string, not as a change of key
  const was: Setting | undefined = props.before
    ? leverPicture(props.strings.map((string, index) => ({ ...string, leverEngaged: Boolean(props.before![index]) })), props.keyBefore).general
    : undefined
  // A staff of more than a note or two has a line of the row to itself
  const written = new Set([...leverPicture(set, props.chosenKey).odd.map(string => string.stringIndex), ...moved]).size
  return (
    <>
      <div className={`s-lstaff ${written > 2 ? 'is-wide' : ''}`} aria-hidden="true">
        <LeverStaff
          strings={set}
          changed={moved}
          small
          signature={props.keySignature}
          chosenKey={props.chosenKey}
          was={was}
          fit
          labelSize={14}
          // Down the side a long staff has the width of the list, and goes on to a second line; along the top it has the room it needs
          scale={props.side ? (written > 2 ? 0.76 : 0.7) : 0.72}
          wrapAt={props.side && written > 2 ? 368 : undefined}
        />
      </div>
      <div className="s-row-words">
        <span className="s-lname">{name}</span>
        {how && (
          <span className="s-how">
            {tone && <i className={`s-pip ${tone === 'is-bad' ? 'is-bad' : ''}`} />}
            <span className="s-how-text">{how}</span>
          </span>
        )}
      </div>
    </>
  )
})

/** The lever chart of the piece: every setting in order. Choosing one opens it for work. */
function LeverChart({ steps, strings, tuning, keySignature, side, ...rest }: LeverChartProps) {
  return (
    <Chart
      caption="Lever chart"
      next="Next lever change"
      rows={steps.map((step, i) => {
        const before = i > 0 ? steps[i - 1].levers : null
        // The name is given where the setting arrives at it, not at every setting that stays there
        const called = step.name && (i === 0 || steps[i - 1].name !== step.name) ? step.name : undefined
        const { name, how } = wordsOf({ strings, tuning, levers: step.levers, before, chosenKey: step.key, called, timing: step.timing })
        return {
          id: step.id,
          label: step.label,
          said: `${name}${how ? `, ${how}` : ''}.`,
          body: <LeverRow strings={strings} tuning={tuning} levers={step.levers} before={before} chosenKey={step.key} keyBefore={i > 0 ? steps[i - 1].key : undefined} called={called} keySignature={keySignature} timing={step.timing} side={side} />
        }
      })}
      hint={
        <>
          <span className="s-cap">To keep track of the levers</span>
          <ol>
            <li><span><b>Choose the tuning and the key</b> the piece starts in.</span></li>
            <li><span>When a note has to change, press <b>Next lever change</b> and change it there.</span></li>
            <li><span>The chart keeps every setting, and shows which levers move between them.</span></li>
          </ol>
        </>
      }
      side={side}
      {...rest}
    />
  )
}

export default LeverChart
