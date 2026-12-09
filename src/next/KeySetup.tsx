import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Allowed, FoundSetting, LETTERS, Letter, PITCH_SET_TYPES, Setting,
  findSettings, noteName, optionsFor, pitchClass, pitchSet, pitchSetType, settingToText, settingsEqual, smallestConflict, solveForNotes, soundingSet, spellPitchClass
} from '../theory/harp'
import { LEVER_TUNINGS, leverAllowed } from '../theory/levers'
import { PLAIN, join } from './logic'
import { readNotes, respelt } from './notes'

/** Notes the composer has said the music needs at a setting. */
export interface Needed {
  notes: number[]
  /** As they were written. */
  spelled: string
  /** For a glissando: no other note may sound. */
  gliss: boolean
}

interface KeySetupProps {
  /** What the button says. */
  label: string
  /** The setting that is open, note by note; null where the octaves of a lever harp differ. */
  current: Setting | null
  /** The setting to count the changes from: the one before, or this one at the start. */
  from: Setting
  /** On a lever harp, what each note can be as the harp is tuned; nothing for a pedal harp, which can be set any way. */
  allowed?: Allowed
  /** What it costs to get to a setting from the one before, in a few words: "2 pedals, one each foot". */
  cost: (setting: Setting) => string
  /**
   * Use a setting. With it come the notes of the key it is written in, where it has one (G harmonic minor is
   * written in G minor), the notes it was worked out from, where it was, and what it was asked for by name
   * ("D Dorian"), where it was asked for by name.
   */
  onUse: (setting: Setting, written: number[] | null, needed: Needed | null, name?: string) => void
  /** A setting is being looked at, before it is used; null when it no longer is. */
  onConsider: (setting: Setting | null) => void
  /**
   * On a lever harp: the keys the harp can be set to as it is tuned, flattest first, and what the tuning is called.
   * Given these, the sheet is a plain list of them, with the modes and other scales kept out of the way.
   */
  keys?: Array<{ fifths: number; major: string; minor: string; raised: Letter[]; setting: Setting }>
  tuned?: string
  /** Counted up each time the sheet is asked for from elsewhere, to type the notes of a passage. */
  askNotes?: number
}

// How each kind is called after its tonic: "D Dorian", "G harmonic minor"
const CALLED: Record<string, string> = {
  major: 'major', minor: 'minor', 'harmonic-minor': 'harmonic minor', 'melodic-minor': 'melodic minor',
  dorian: 'Dorian', phrygian: 'Phrygian', lydian: 'Lydian', mixolydian: 'Mixolydian',
  'whole-tone': 'whole-tone', 'major-pentatonic': 'major pentatonic', 'minor-pentatonic': 'minor pentatonic'
}
const ROWS: Array<{ name: string; kinds: Array<[string, string]> }> = [
  { name: 'Key', kinds: [['major', 'Major'], ['minor', 'Minor'], ['harmonic-minor', 'Harmonic minor'], ['melodic-minor', 'Melodic minor']] },
  { name: 'Mode', kinds: [['dorian', 'Dorian'], ['phrygian', 'Phrygian'], ['lydian', 'Lydian'], ['mixolydian', 'Mixolydian']] },
  { name: 'Other', kinds: [['whole-tone', 'Whole-tone'], ['major-pentatonic', 'Major pentatonic'], ['minor-pentatonic', 'Minor pentatonic']] }
]
const CHORDS = PITCH_SET_TYPES.filter(type => type.group === 'Chords')
// What a mode shares its notes with: semitones from its tonic up to the tonic of that major key
const PARENT: Record<string, number> = { minor: 3, dorian: 10, phrygian: 8, lydian: 7, mixolydian: 5 }
/** The other name of each black note: a key on D flat is found under C sharp. */
const OTHER: Record<number, string> = { 1: 'D♭', 3: 'D♯', 6: 'G♭', 8: 'G♯', 10: 'A♯' }

/** How many strings are spelt the long way round (B♯, C♭, E♯, F♭): right, but harder to read. */
const awkward = (setting: Setting): number =>
  (setting.B === 'sharp' ? 1 : 0) + (setting.C === 'flat' ? 1 : 0) + (setting.E === 'sharp' ? 1 : 0) + (setting.F === 'flat' ? 1 : 0)

/** The string that gives a note in a setting. */
const stringOf = (pc: number, setting: Setting): Letter | undefined => LETTERS.find(letter => pitchClass(letter, setting[letter]) === pc)

/** Something typed that is a chord symbol or a key by name, not a note. */
const isSymbol = (word: string): boolean =>
  /^[A-Ga-g][b#♭♯]?(m|maj|min|dim|aug|sus|add|M|7|9|6|11|13|°|ø|\+)/.test(word) || /^(major|minor|maj|min|dorian|phrygian|lydian|mixolydian|chord|scale|key|pentatonic|dim|aug|sus\d?|7th|9th)$/i.test(word)

const tick = (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)

/**
 * Setting the whole harp at once: for a key, a mode, a scale or a chord on
 * any tonic, or from the notes a passage needs. The last is where the harp
 * is least obvious: two notes that fall on one string (C and C sharp) have to
 * be shared out among its neighbours, and a glissando must sound nothing
 * else. What the harp would be set to is shown before it is used, with what
 * it costs to get there; on a lever harp, whether the harp as it is tuned
 * can be set that way at all.
 */
function KeySetup({ label, current, from, allowed, cost, onUse, onConsider, keys, tuned, askNotes = 0 }: KeySetupProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ left: number; top: number }>({ left: 0, top: 0 })
  const [root, setRoot] = useState(0)
  const [kind, setKind] = useState('major')
  /** A tonic or a kind has been chosen since the sheet was opened: until then nothing is pressed and nothing is offered. */
  const [picked, setPicked] = useState(false)
  const [typed, setTyped] = useState('')
  const [gliss, setGliss] = useState(false)
  /** On a lever harp: the modes and other scales are shown too. */
  const [more, setMore] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)

  const read = useMemo(() => readNotes(typed), [typed])
  /** The setting is being worked out from notes typed, not from a tonic and a kind. */
  const byNotes = typed.trim() !== ''
  /** Something typed could not be read as a note: nothing is offered until it can, since the answer would be to another question. */
  const unread = read.unread.length > 0

  /** Each time it is opened it starts clean: what was chosen or typed for another setting is not this one's. */
  const start = () => {
    setTyped('')
    setGliss(false)
    setMore(false)
    setPicked(false)
    setOpen(true)
  }
  const asked = useRef(askNotes)
  useEffect(() => {
    if (askNotes === asked.current) return
    asked.current = askNotes
    start()
    window.setTimeout(() => field.current?.focus(), 0)
  }, [askNotes])

  useLayoutEffect(() => {
    if (!open || !button.current || !panel.current) return
    const rect = button.current.getBoundingClientRect()
    const size = panel.current.getBoundingClientRect()
    setAt({
      left: Math.max(8, Math.min(window.innerWidth - size.width - 8, rect.left)),
      top: Math.max(8, Math.min(window.innerHeight - size.height - 8, rect.bottom + 6))
    })
  }, [open, root, kind, typed, gliss, more, picked])

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        button.current?.focus()
      } else if (panel.current?.contains(e.target as Node) || button.current?.contains(e.target as Node)) {
        return
      }
      setOpen(false)
      onConsider(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close, true)
    }
  }, [open, onConsider])

  const type = pitchSetType(kind)!
  const target = useMemo(() => (byNotes ? read.notes : pitchSet(root, type)), [byNotes, read, root, type])
  const seven = !byNotes && type.intervals.length === 7
  const chord = !byNotes && type.group === 'Chords'
  /** There is something to answer. */
  const asking = byNotes ? read.notes.length > 0 && !unread : picked

  const found = useMemo(() => {
    // A passage needs its notes and may have others beside them; anything else must sound those notes and no others
    if (byNotes && !gliss) return { exact: solveForNotes(target, { from, allowed }), near: [] as FoundSetting[] }
    return findSettings(target, { from, allowed })
  }, [byNotes, gliss, target, from, allowed])
  /** A scale as it is written: each of its notes on the next string up from the one before. D♭ major and C♯ major are both that. */
  const inOrder = (setting: Setting) => {
    const first = LETTERS.indexOf(stringOf(root, setting) ?? 'C')
    return type.intervals.every((interval, i) => stringOf((root + interval) % 12, setting) === LETTERS[(first + i) % 7])
  }
  const written7 = found.exact.filter(result => inOrder(result.setting))
  // Where no spelling runs in order (it would take a double sharp), the plainest there is: with E and F, not with F♭ and E♯
  const plainest = Math.min(...found.exact.map(result => awkward(result.setting)))
  // From notes, only the nearest way: the others differ in pedals the notes do not use, and cost more
  const nearest = found.exact.length > 0 ? found.exact[0].moves : 0
  const exact = !asking
    ? []
    : byNotes
      ? found.exact.filter(result => result.moves === nearest).slice(0, 2)
      : (seven ? (written7.length > 0 ? written7 : found.exact.filter(result => awkward(result.setting) === plainest)) : found.exact).slice(0, 4)
  const near = asking && exact.length === 0 ? found.near.slice(0, 3) : []
  const conflict = useMemo(
    () => (asking && byNotes && exact.length === 0 && near.length === 0 ? (allowed ? smallestConflict(target, allowed) : smallestConflict(target)) : null),
    [asking, byNotes, exact.length, near.length, target, allowed]
  )

  /** The tonics this harp can be set to for the kind chosen: on a lever harp not all of them. */
  const within = useMemo(
    () => PLAIN.map((_, pc) => !allowed || solveForNotes(pitchSet(pc, type), { allowed }).length > 0),
    [allowed, type]
  )

  const askedAs = (pc: number) => read.names.get(pc) ?? PLAIN[pc]
  const kindName = CALLED[kind] ?? type.name.toLowerCase()
  /**
   * A setting by name. A scale of seven notes is named as the harp spells its tonic (C♯ major and D♭ major are two
   * settings); anything else by the tonic that was pressed; from notes, by those notes as they were typed.
   */
  const called = (setting: Setting) => (byNotes
    ? target.map(askedAs).join(' ')
    : `${seven ? spellPitchClass(root, setting) : PLAIN[root]} ${kindName}`)
  /** Its notes upwards from the tonic, as the harp spells them; for fewer than seven, every string, since two will share a note. */
  const spelt = (setting: Setting) => (seven
    ? type.intervals.map(interval => spellPitchClass((root + interval) % 12, setting)).join(' ')
    : allowed
      // A lever harp's strings run C to B; the pedals' order, and the line between the feet, are not its business
      ? LETTERS.map(letter => noteName(letter, setting[letter], true)).join(' ')
      : settingToText(setting))

  // The key a setting is written in: its own notes for a key or a mode, the natural minor for the other minors
  const written = byNotes
    ? null
    : kind === 'harmonic-minor' || kind === 'melodic-minor' ? pitchSet(root, pitchSetType('minor')!) : seven ? target : null

  const use = (result: FoundSetting, name: string) => {
    if (byNotes) {
      onUse(result.setting, null, { notes: read.notes, spelled: [...read.names.values()].join(' '), gliss })
    } else {
      // A chord is for a glissando: every string sounds one of its notes, and that is kept an eye on afterwards
      onUse(result.setting, written, chord ? { notes: soundingSet(result.setting), spelled: '', gliss: true } : null, name)
    }
    close()
  }

  // Why the harp cannot be set this way
  let cannot = null
  if (conflict) {
    const strings = [...new Set(conflict.flatMap(pc => optionsFor(pc, allowed).map(option => option.letter)))]
    cannot = (
      <p className="s-setup-none">
        <b>Not together.</b> {join(conflict.map(askedAs))} have only the {join(strings)} {strings.length === 1 ? 'string' : 'strings'} between them,
        and a string gives one note at a time. Leave one out, or change {allowed ? 'a lever' : 'a pedal'} between them.
      </p>
    )
  } else if (asking && allowed && exact.length === 0 && near.length === 0) {
    // As it would be set on a harp that could: spelt from the tonic that was pressed, where it can be
    const ways = [...findSettings(target).exact, ...solveForNotes(target)].map(result => result.setting)
    const wanted = ways.find(setting => byNotes || spellPitchClass(root, setting) === PLAIN[root]) ?? ways[0]
    const lacking = wanted ? LETTERS.filter(letter => !allowed[letter].includes(wanted[letter])).map(letter => noteName(letter, wanted[letter], true)) : []
    const has: string[] = []
    const respelt: string[] = []
    for (const tuning of LEVER_TUNINGS) {
      const way = solveForNotes(target, { allowed: leverAllowed(tuning.open) })[0]
      if (!way) continue
      const tonic = spellPitchClass(root, way.setting)
      const harp = tuning.name.replace(' major', '')
      if (byNotes || tonic === PLAIN[root]) has.push(harp)
      else respelt.push(`as ${tonic} ${kindName} on a harp tuned in ${harp}`)
    }
    cannot = (
      <p className="s-setup-none">
        <b>{byNotes ? 'Not' : `${PLAIN[root]} ${kindName} is not`} on this harp as it is tuned.</b>
        {lacking.length > 0 && <> This harp has no {join(lacking).replace(' and ', ' or ')}.</>}
        {has.length > 0
          ? <> A harp tuned in {join(has).replace(' and ', ' or ')} has it.</>
          : respelt.length > 0 ? <> It can be had {respelt[0]}.</> : ' No usual tuning has it.'}
      </p>
    )
  }

  const row = (result: FoundSetting, extras?: string) => {
    const on = current !== null && settingsEqual(result.setting, current)
    const parent = byNotes ? undefined : PARENT[kind]
    const other = byNotes ? respelt(target, read.names, result.setting) : []
    const name = extras ? `${called(result.setting)}, with ${extras}` : called(result.setting)
    return (
      <div
        key={LETTERS.map(letter => result.setting[letter]).join()}
        className="s-setup-row"
        onPointerEnter={() => onConsider(on ? null : result.setting)}
        onPointerLeave={() => onConsider(null)}
      >
        <div>
          <span className="s-setup-name">{name}</span>
          <span className="s-setup-notes">{spelt(result.setting)}</span>
          <span className="s-setup-cost">
            {[
              on ? '' : cost(result.setting),
              ...other,
              parent !== undefined ? `the notes of ${spellPitchClass((root + parent) % 12, result.setting)} major` : ''
            ].filter(Boolean).join(' · ')}
          </span>
        </div>
        {on
          ? <span className="s-way-set">{tick}Already set</span>
          : <button className="s-btn is-solid" onClick={() => use(result, name)}>Set</button>}
      </div>
    )
  }

  // On a lever harp each key raises what the one before it raises and one note more: said in that order
  const added = (keys ?? []).map((key, i) => (i === 0 ? '' : key.raised.find(letter => !keys![i - 1].raised.includes(letter)) ?? ''))
  const close = () => {
    onConsider(null)
    setOpen(false)
    button.current?.focus()
  }
  const choose = (pc: number | null, id: string | null) => {
    if (pc !== null) setRoot(pc)
    if (id !== null) setKind(id)
    setPicked(true)
    setTyped('')
  }

  const chip = (id: string, text: string) => (
    <button key={id} className="s-chip" aria-pressed={picked && !byNotes && kind === id} onClick={() => choose(null, id)}>{text}</button>
  )
  const symbols = read.unread.filter(isSymbol)

  return (
    <>
      <button
        ref={button}
        className="s-btn is-line s-setup-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Set the whole harp at once: for a key, a scale or a chord, or from the notes a passage needs"
        onClick={() => (open ? close() : start())}
      >
        {label}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>

      {open && (
        <div ref={panel} className="s-setup" role="dialog" aria-label="Set the whole harp at once" style={at}>
          {keys && (
            <>
              <h3 className="s-setup-title">Keys on a harp tuned in {tuned}</h3>
              <div className="s-keylist" role="group" aria-label="Keys this harp can be set to">
                <div className="s-keyhead" aria-hidden="true"><span>Major</span><span>Minor</span><span>Levers up</span></div>
                {keys.map((key, i) => {
                  const on = current !== null && settingsEqual(key.setting, current)
                  return (
                    <button
                      key={key.fifths}
                      className="s-keyrow"
                      aria-pressed={on}
                      onPointerEnter={() => onConsider(on ? null : key.setting)}
                      onPointerLeave={() => onConsider(null)}
                      onFocus={() => onConsider(on ? null : key.setting)}
                      onBlur={() => onConsider(null)}
                      onClick={() => {
                        onUse(key.setting, soundingSet(key.setting), null)
                        close()
                      }}
                    >
                      <b>{key.major}</b>
                      <span>{key.minor}</span>
                      <span className="s-keyrow-up">{i === 0 ? 'none' : added.slice(1, i + 1).join(' ')}</span>
                      {on && <svg width="14" height="14" viewBox="0 0 14 14" aria-label="set here"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    </button>
                  )
                })}
              </div>
              {keys.length > 1 && (
                <p className="s-setup-foot">
                  With every lever down this harp is in {keys[0].major}; with every lever up, in {keys[keys.length - 1].major}. A key beyond those needs another tuning.
                </p>
              )}
              <button
                className="s-others"
                aria-expanded={more}
                onClick={() => {
                  // The keys are in the list above: here it starts with what the list has not got
                  if (!more && (kind === 'major' || kind === 'minor')) setKind('dorian')
                  setMore(shown => !shown)
                }}
              >
                {more ? 'Fewer' : 'Modes and other scales'}
              </button>
            </>
          )}

          {(!keys || more) && (
          <>
          <div className="s-setup-line">
            <span className="s-cap">Tonic</span>
            <div className="s-chips is-notes" role="group" aria-label="Tonic">
              {PLAIN.map((name, pc) => (
                <button
                  key={pc}
                  className={`s-chip ${within[pc] ? '' : 'is-out'} ${OTHER[pc] ? 'is-two' : ''}`}
                  aria-pressed={picked && !byNotes && root === pc}
                  aria-label={OTHER[pc] ? `${name} or ${OTHER[pc]}` : name}
                  title={within[pc] ? undefined : 'Not on this harp as it is tuned'}
                  onClick={() => choose(pc, null)}
                >
                  {/* A black note goes by both its names, the sharp above the flat */}
                  {OTHER[pc] ? (name.endsWith('♯') ? <><span>{name}</span><span>{OTHER[pc]}</span></> : <><span>{OTHER[pc]}</span><span>{name}</span></>) : name}
                </button>
              ))}
            </div>
          </div>
          {keys ? (
            <div className="s-setup-line is-top">
              <span className="s-cap">Scale</span>
              <div className="s-chips" role="group" aria-label="Scale">
                {ROWS.flatMap(line => line.kinds).filter(([id]) => id !== 'major' && id !== 'minor').map(([id, text]) => chip(id, text))}
              </div>
            </div>
          ) : ROWS.map(line => (
            <div key={line.name} className="s-setup-line">
              <span className="s-cap">{line.name}</span>
              <div className="s-chips" role="group" aria-label={line.name}>{line.kinds.map(([id, text]) => chip(id, text))}</div>
            </div>
          ))}
          {!keys && (
          <>
          <div className="s-setup-line">
            <span className="s-cap">Chord</span>
            <select
              className="s-select"
              value={picked && chord ? kind : ''}
              aria-label="A chord, for a glissando"
              onChange={e => {
                if (e.target.value) choose(null, e.target.value)
              }}
            >
              <option value="">For a glissando…</option>
              {CHORDS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </div>

          <div className="s-setup-line is-notes">
            <span className="s-cap">Or notes</span>
            <div>
              <input
                ref={field}
                className="s-field"
                value={typed}
                placeholder="The notes a passage needs: C C# D Eb Bb"
                aria-label="The notes a passage needs"
                spellCheck={false}
                onChange={e => setTyped(e.target.value)}
              />
              <label className="s-check" title="Every string must sound one of these notes, and no other">
                <input type="checkbox" checked={gliss} onChange={e => setGliss(e.target.checked)} />
                for a glissando: nothing else may sound
              </label>
              {unread && (
                <p className="s-setup-unread">
                  Not read: {read.unread.slice(0, 4).join(' ')}.{' '}
                  {symbols.length > 0
                    ? 'For a key or a chord, choose it above. Here, write its notes: C E G B.'
                    : 'Write notes as A to G, with b or # after.'}
                </p>
              )}
            </div>
          </div>
          </>
          )}

          <div className="s-setup-found" role="status">
            {exact.map(result => row(result))}
            {near.length > 0 && (
              <p className="s-setup-none">
                {type.intervals.length < 7 && !byNotes
                  ? `No setting gives these ${type.intervals.length} notes and nothing else: ${7 - type.intervals.length === 1 ? 'one string is' : 'some strings are'} left over. The nearest:`
                  : 'No setting gives these notes and nothing else. The nearest:'}
              </p>
            )}
            {near.map(result => row(result, join(result.extras.map(pc => spellPitchClass(pc, result.setting)))))}
            {cannot}
          </div>
          </>
          )}
        </div>
      )}
    </>
  )
}

export default KeySetup
