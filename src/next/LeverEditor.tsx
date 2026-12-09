import { useMemo, useState } from 'react'
import { LeverRangeStaff } from '../components/Staff'
import { LETTERS, Letter, Setting, noteName, settingsEqual, soundingSet } from '../theory/harp'
import { LEVER_TUNINGS, OpenTuning, availableKeys, leverAccidental, leverAllowed, leversForSetting, matchTuning, uniformSetting } from '../theory/levers'
import { leverPicture, oddStrings } from '../theory/leverPicture'
import { LeverHarpString } from '../types'
import KeySetup from './KeySetup'
import { flipped, nearestKey, some } from './logic'

interface LeverEditorProps {
  /** The harp's strings as tuned, every lever down. */
  strings: LeverHarpString[]
  tuning: OpenTuning
  /** Which levers are up in the setting that is open. */
  levers: boolean[]
  /** The key chosen for it, in fifths, if one has been. */
  chosenKey?: number
  /** What it was set to by name ("D Dorian"), while it is still set so. */
  name?: string
  /** The levers of the setting before, if there is one. */
  before: boolean[] | null
  keySignature: boolean
  onKeySignature: (shown: boolean) => void
  /** The levers are moved; with a key when a key was chosen, and its name when it was chosen by name. */
  onLevers: (levers: boolean[], key?: number, name?: string) => void
  /** Sound a string, as the levers given have it. */
  onPluck: (stringIndex: number, levers: boolean[]) => void
  /** Tune the harp another way. */
  onRetune: (tuning: OpenTuning) => void
}

/**
 * One lever setting, open for work: every string of the harp with its own
 * lever, since on a lever harp each string is its own matter. A click on a
 * lever or its note moves that string and no other. Under them, small, each
 * note can be moved in every octave at once. What a click would do is said,
 * and shown, before it is made.
 */
function LeverEditor({ strings, tuning, levers, chosenKey, name, before, keySignature, onKeySignature, onLevers, onPluck, onRetune }: LeverEditorProps) {
  const [over, setOver] = useState<number | null>(null)
  const [overLetter, setOverLetter] = useState<Letter | null>(null)
  const [considered, setConsidered] = useState<Setting | null>(null)

  const up = (index: number) => Boolean(levers[index])
  const set = useMemo(() => strings.map((string, i) => ({ ...string, leverEngaged: Boolean(levers[i]) })), [strings, levers])
  const keys = useMemo(() => availableKeys(tuning), [tuning])
  const allowed = useMemo(() => leverAllowed(tuning), [tuning])
  // The key the setting is in: the one chosen, or the one its levers give
  const picture = useMemo(() => leverPicture(set, chosenKey), [set, chosenKey])
  const letterOf = (index: number) => strings[index].baseNote[0] as Letter
  const named = (index: number, raised: boolean) => noteName(letterOf(index), leverAccidental(tuning, letterOf(index), raised), true)

  // ---- The seven notes: what each is in every octave, or that its octaves differ
  const octaves = (letter: Letter) => strings.map((_, i) => i).filter(i => letterOf(i) === letter)
  const mixed = LETTERS.filter(letter => new Set(octaves(letter).map(up)).size > 1)
  /** Each note as it stands: where its octaves differ, as most of them have it. */
  const shown = LETTERS.reduce<Setting>((setting, letter) => {
    const raised = octaves(letter).filter(up).length * 2 > octaves(letter).length
    return { ...setting, [letter]: leverAccidental(tuning, letter, raised) }
  }, { ...picture.general })
  /**
   * What a press on a note's small button would do. Where its octaves agree, move them all. Where they differ, bring
   * them into line: finishing what was begun at this setting if some of them have moved here, otherwise as most of them are.
   */
  const aim = (letter: Letter): boolean => {
    const all = octaves(letter)
    const raised = all.filter(up).length
    if (raised === 0 || raised === all.length) return raised === 0
    const moved = before ? all.filter(i => up(i) !== Boolean(before[i])) : []
    if (moved.length > 0 && moved.every(i => up(i) === up(moved[0]))) return up(moved[0])
    return raised * 2 > all.length
  }
  /** Set a note in every octave. */
  const choose = (letter: Letter, raised: boolean) => {
    onLevers(levers.map((lever, i) => (letterOf(i) === letter ? raised : Boolean(lever))))
  }
  // ---- One string
  const flip = (index: number) => {
    const moved = levers.map((lever, i) => (i === index ? !lever : Boolean(lever)))
    onLevers(moved)
    // The string is heard as it is now
    onPluck(index, moved)
  }

  // ---- The whole harp at once
  const inKey = picture.inKey ? keys.find(key => settingsEqual(key.setting, picture.general)) : undefined
  const leversFor = (setting: Setting) => leversForSetting(strings, tuning, setting)
  const use = (setting: Setting, written: number[] | null, _needed: unknown, called?: string) => {
    const sameNotes = (key: { setting: Setting }) => written !== null && soundingSet(key.setting).join() === written.join()
    onLevers(leversFor(setting), keys.find(sameNotes)?.fifths ?? nearestKey(setting, keys), called)
  }

  // ---- What a click on a string would do, said and shown before it is made
  let ready: number[] = []
  let status: JSX.Element
  if (considered) {
    ready = flipped(levers, leversFor(considered))
    status = <>{ready.length === 0 ? 'The harp is set this way now.' : `${ready.length} ${ready.length === 1 ? 'lever' : 'levers'} would move.`}</>
  } else if (overLetter) {
    const to = aim(overLetter)
    const becomes = noteName(overLetter, leverAccidental(tuning, overLetter, to), true)
    ready = octaves(overLetter).filter(i => up(i) !== to)
    status = ready.length === octaves(overLetter).length ? (
      <><b>Every {overLetter}</b>: click to {to ? 'raise' : 'lower'} all {ready.length} to <b>{becomes}</b>.</>
    ) : (
      <>
        <b>Every {overLetter}</b>: click to {to ? 'raise' : 'lower'} {ready.length <= 3 ? ready.map(i => `${overLetter}${strings[i].octave}`).join(', ') : `the other ${ready.length}`} too,
        so that every {overLetter} is <b>{becomes}</b>.
      </>
    )
  } else if (over !== null) {
    ready = [over]
    status = (
      <>
        <b>{named(over, up(over))}{strings[over].octave}</b>: click to {up(over) ? 'lower' : 'raise'} this one string to <b>{named(over, !up(over))}</b>.
      </>
    )
  } else {
    status = <>Click a string, or its note, to move its lever. A lever up closes on the string and makes it a semitone higher.</>
  }

  return (
    <section className="s-each">
      <div className="s-blockcap">
        <span className="s-cap">Tuning</span>
        <select
          className="s-select"
          value={matchTuning(tuning)?.id ?? ''}
          aria-label="How the harp is tuned, with every lever down"
          title="How the harp is tuned with every lever down. It is the same for the whole piece."
          onChange={e => {
            const to = LEVER_TUNINGS.find(preset => preset.id === e.target.value)
            if (to) onRetune(to.open)
          }}
        >
          {!matchTuning(tuning) && <option value="">its own</option>}
          {LEVER_TUNINGS.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select>
        <span className="s-cap">Key</span>
        <KeySetup
          label={name ?? (inKey
            // A string or two set apart from the key are named; more are counted
            ? `${inKey.major} · ${inKey.minor}${picture.odd.length === 0 ? '' : picture.odd.length <= 2 ? `, with ${oddStrings(set, chosenKey).replace(', ', ' and ')}` : `, ${some(picture.odd.length, 'string')} altered`}`
            : 'Choose a key')}
          current={uniformSetting(set, tuning)}
          from={picture.general}
          allowed={allowed}
          cost={() => ''}
          onUse={use}
          onConsider={setConsidered}
          keys={keys}
          tuned={matchTuning(tuning)?.name.replace(' major', '') ?? 'its own way'}
        />
        <p className="s-status" role="status">{status}</p>
      </div>
      <div className="s-range">
        <LeverRangeStaff
          strings={set}
          rail
          signature={keySignature}
          chosenKey={chosenKey}
          changed={before ? flipped(before, levers) : []}
          ready={ready}
          onToggle={flip}
          onOver={index => setOver(index)}
        />
      </div>

      <div className="s-under">
        {/* A note in every octave at once: there if wanted, but the strings above are the thing */}
        <div className="s-octaves" role="group" aria-label="Move a note's levers in every octave at once">
          <span className="s-tip">In every octave</span>
          {LETTERS.map(letter => {
            const apart = mixed.includes(letter)
            const to = aim(letter)
            return (
              <button
                key={letter}
                className="s-oct"
                onClick={() => choose(letter, to)}
                onPointerEnter={() => setOverLetter(letter)}
                onPointerLeave={() => setOverLetter(null)}
                onFocus={() => setOverLetter(letter)}
                onBlur={() => setOverLetter(null)}
                aria-label={`Every ${letter}: ${apart ? 'the octaves differ' : noteName(letter, shown[letter], true)}. Set them all to ${noteName(letter, leverAccidental(tuning, letter, to), true)}`}
              >
                <b>{noteName(letter, shown[letter], true)}</b>
                {apart && <i>*</i>}
                <span>{noteName(letter, leverAccidental(tuning, letter, to), true)}</span>
              </button>
            )
          })}
          {mixed.length > 0 && <span className="s-tip s-oct-note">* not the same in every octave</span>}
        </div>
        <label className="s-check" title="With it, a note carries a sign only where it departs from the key, or where its lever moves here. Without, every raised note carries its own. The chart is written the same way.">
          <input type="checkbox" checked={keySignature} onChange={e => onKeySignature(e.target.checked)} />
          Show the key signature
        </label>
      </div>
    </section>
  )
}

export default LeverEditor
