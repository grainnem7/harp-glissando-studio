import './boards.css'
import PedalBoard from './PedalBoard'
import PedalGlyph from './PedalGlyph'
import { SettingStaff } from './Staff'
import {
  ALL_NATURAL,
  Accidental,
  Letter,
  Setting,
  doublings,
  nameSetting,
  noteName,
  settingToText,
  settingsEqual,
  spellPitchClass,
  soundingSet
} from '../theory/harp'
import { copyDiagramImage, copyText, downloadDiagramSvg } from '../export/pedalDiagram'
import { settingLetters } from '../score/exportMusicXml'
import { useFlash } from '../hooks/useFlash'

interface PedalDeckProps {
  setting: Setting
  onChange: (letter: Letter, accidental: Accidental) => void
  highlighted?: Letter | null
}

/** The pedals, at the foot of the instrument, and the notes they give on a slip of manuscript. */
export function PedalDeck({ setting, onChange, highlighted }: PedalDeckProps) {
  return (
    <div className="deck deck-pedal on-instrument">
      <div className="deck-pedals">
        <PedalBoard setting={setting} onChange={onChange} highlighted={highlighted} />
        <p className="deck-hint">Click or drag a pedal. Up is flat, the middle natural, down sharp.</p>
      </div>
      <figure className="score score-notes">
        <SettingStaff setting={setting} onChange={onChange} accent={highlighted ? [highlighted] : []} />
        <figcaption>The notes the harp has now, in every octave. Click a note to move its pedal.</figcaption>
      </figure>
    </div>
  )
}

interface PedalConsoleProps {
  setting: Setting
  onSet: (setting: Setting) => void
  onAddToPlan: () => void
}

/** What the current pedal setting is called, how it is written, and what to do with it. */
export function PedalConsole({ setting, onSet, onAddToPlan }: PedalConsoleProps) {
  const [flash, setFlash] = useFlash()
  const text = settingToText(setting)
  const name = nameSetting(setting)
  const doubled = doublings(setting)
  // A setting with no common name is called by its notes, from C upwards
  const spelled = soundingSet(setting).map(pc => spellPitchClass(pc, setting)).join(' ')

  const copySetting = async (e: { shiftKey: boolean }) => {
    // With Shift: on two lines, right-foot pedals above left-foot ones, as harpists stack them
    const copied = await copyText(e.shiftKey ? settingLetters(setting) : text)
    setFlash(copied ? (e.shiftKey ? 'Copied on two lines, right foot above left' : 'Copied as text') : 'Could not copy: select the text instead')
  }

  const copyImage = async () => {
    try {
      const result = await copyDiagramImage(setting)
      setFlash(result === 'copied' ? 'Diagram copied: paste it into your score' : 'Diagram saved as a PNG file')
    } catch {
      setFlash('Could not create the diagram image')
    }
  }

  return (
    <section className="console" aria-label="Pedal setting">
      <div className="console-title">
        <h2 className="setting-name note-text">{name ?? spelled}</h2>
        <p className="setting-notes" role="status">
          {flash
            ? <span className="flash">{flash}</span>
            : doubled.length === 0
              ? name ? 'Seven different notes to the octave.' : 'Seven different notes; not a common scale.'
              : <>
                  <span className="note-text">{doubled.map(d => d.letters.map(l => noteName(l, setting[l], true)).join(' = ')).join(', ')}</span>
                  {doubled.length === 1 ? ' sound' : ' each sound'} the same pitch, so a glissando repeats {doubled.length === 1 ? 'it' : 'them'}.
                </>}
        </p>
      </div>

      <div className="console-written" title="How this setting is written in a score">
        <PedalGlyph setting={setting} unit={9} />
        <code className="setting-text note-text">{text}</code>
      </div>

      <div className="console-actions">
        <button className="btn btn-primary" onClick={onAddToPlan}>Add to chart</button>
        <button className="btn" onClick={copySetting} title="Copy the setting as text, to type into a part. Hold Shift to copy it on two lines, right foot above left.">Copy text</button>
        <button className="btn" onClick={copyImage} title="Copy the pedal diagram as an image, to paste into your score">Copy diagram</button>
        <button className="btn btn-ghost" onClick={() => downloadDiagramSvg(setting)} title="Download the pedal diagram as an SVG file">SVG</button>
        <button
          className="btn btn-ghost"
          onClick={() => onSet(ALL_NATURAL)}
          disabled={settingsEqual(setting, ALL_NATURAL)}
          title="Set every pedal to natural"
        >
          Reset
        </button>
      </div>
    </section>
  )
}
