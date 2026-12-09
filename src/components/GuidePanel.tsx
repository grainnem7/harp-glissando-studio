import { ReactNode } from 'react'
import './panels.css'
import PedalGlyph from './PedalGlyph'
import { SettingStaff } from './Staff'
import { Setting } from '../theory/harp'

interface GuidePanelProps {
  mode: 'pedal' | 'lever'
}

const E_FLAT_MAJOR: Setting = { C: 'natural', D: 'natural', E: 'flat', F: 'natural', G: 'natural', A: 'flat', B: 'flat' }
const RESPELLED: Setting = { C: 'natural', D: 'flat', E: 'natural', F: 'natural', G: 'natural', A: 'natural', B: 'natural' }

const Topic = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="topic" open={open}>
    <summary>{title}</summary>
    <div className="topic-body">{children}</div>
  </details>
)

/*
 * What follows is drawn from what harpists and orchestration teachers publish
 * for composers (see the README for sources). Where they disagree, the guide
 * says so rather than choosing a side.
 */

const PedalGuide = () => (
  <>
    <Topic title="How the pedals work" open>
      <p>
        A harp has only seven strings to the octave, one for each letter name, like the white keys of a piano. The C strings
        are red and the F strings black or dark blue so the player can find their place.
      </p>
      <p>
        Seven pedals, one per letter, change <em>every</em> string of that letter at once, in all octaves. Each pedal has
        three notches: up is flat, the middle is natural, down is sharp. So the harp can never have G♮ and G♯ at the same
        moment, even in different octaves.
      </p>
      <p>
        But G♯ can also be played on the A string as A♭, as long as A♮ is not needed too. Thinking in these enharmonic
        spellings is most of the art of writing for harp. Only D, G and A naturals have no second string that can sound them.
      </p>
      <p>
        Strings sound fullest when they are flat, at their longest. Flat keys ring more than sharp ones, and C♭ major is the
        harp's home key.
      </p>
    </Topic>

    <Topic title="Reading a pedal diagram, and a worked respelling">
      <p>
        Harpists write a setting as a small diagram. The seven marks are the pedals in the order they sit on the harp,
        D C B for the left foot, then E F G A for the right. A mark above the line is flat, across it natural, below it
        sharp. This is E♭ major:
      </p>
      <div className="guide-figure">
        <PedalGlyph setting={E_FLAT_MAJOR} unit={9} />
        <code className="note-text">D♮ C♮ B♭ | E♭ F♮ G♮ A♭</code>
      </div>
      <p>
        Now suppose the music wants C, C♯ and E together. One string cannot be both C and C♯. But C♯ is the same sound as
        D♭, and the D string is free: set D to flat and write the note as D♭. Nothing is lost, and the harpist reads the
        string to pluck:
      </p>
      <div className="guide-figure guide-figure-score">
        <SettingStaff setting={RESPELLED} small accent={['D']} />
      </div>
      <p>
        The same goes for whole keys. B major on a harp is nearly always written as C♭ major: the same sound, with every
        string at its longest. If the flute reads B major, the harp can still read C♭.
      </p>
    </Topic>

    <Topic title="Changing pedals during the music">
      <p>
        The left foot works D, C and B; the right foot works E, F, G and A. <em>Two pedals can move at the same instant, one
        with each foot.</em> Two on the same side have to follow one another.
      </p>
      <p>
        How long that takes, harpists do not agree: "about one pedal a beat on the same side" is a fair rule at a moderate
        tempo. Pedal work also trades against hand work, so a bar full of changes should be easy for the fingers.
      </p>
      <p>
        A pedal moved while its string is still ringing buzzes, most of all in the bass. Let the note die, damp it, or use
        the other spelling.
      </p>
      <p>
        The further you modulate, the more pedals move: a key a fifth away costs one pedal, a key a semitone away five to
        seven. Fast chromatic writing is not possible: no setting holds more than five neighbouring semitones.
      </p>
    </Topic>

    <Topic title="What to write in the part">
      <p>
        Give the <em>full pedal setting</em> at the start, at new sections and rehearsal marks, and before every glissando,
        as a diagram or as letters (D C B | E F G A).
      </p>
      <p>
        Whether to mark every single change is something harpists disagree about. Many prefer to pencil in their own, and
        all agree that wrong or patchy markings are worse than none. If you do mark them, write only the new position
        ("F♯", not "F♮ to F♯"), with right-foot pedals above left-foot ones when two change together.
      </p>
      <p>
        Pedal markings usually stand between the two staves, on one line: it is where most published parts have them and
        where notation programs put them. Some harpists would sooner have them under the lower staff and keep the middle
        for their own pencil, so Harp Lab lets you choose. Pedal markings belong in the harp part, not the conductor's score.
      </p>
      <p>
        <em>Spell notes as they are played.</em> A♯ and B♭ are different strings to a harpist, so write the one you mean,
        and never a double sharp or double flat: no string is spelled that way.
      </p>
    </Topic>

    <Topic title="Glissandi">
      <p>
        A glissando sweeps across every string, so it sounds whatever the pedals are set to. By tuning neighbouring strings
        to the same pitch (B♯ with C, E♯ with F and so on) it can sound a chord: four different notes is the fewest, as in a
        diminished seventh. The <em>Find</em> tab lists the settings.
      </p>
      <p>
        Write the first seven notes out, then a line to a clearly placed final note, and give the pedal setting. Two or
        three octaves is usual; over a single octave, or slowly, it sounds like a scale. Some chords, such as augmented
        triads, cannot be made pure: an extra note will always sound.
      </p>
    </Topic>

    <Topic title="What the hands can do">
      <p>
        Harpists play with four fingers of each hand; the little fingers are not used. That means <em>at most four notes in
        a hand</em>, eight in all. An octave is a comfortable stretch and a tenth the limit, less in the top octaves. In a
        chord, the wide gap belongs at the top, between thumb and first finger.
      </p>
      <p>
        Writing that falls under a pianist's hand often does not suit the harp. Runs lie well in groups of up to four notes
        in one direction; figures that keep changing direction, quick leaps, and both hands at opposite ends of the
        instrument are hard, because the player has to look at the strings.
      </p>
      <p>
        The right hand does not comfortably reach below G2, where the wire strings begin. The left hand reaches everything,
        though the very top is awkward for it.
      </p>
      <p>
        Quickly repeating one string buzzes and deadens it. Tune a neighbouring string to the same pitch and alternate, or
        alternate the hands.
      </p>
      <p>
        Whether chords are rolled or struck together by default is another thing sources disagree on, so say which you
        want: a wavy line to spread a chord, <em>non arp.</em> or a square bracket to play it together.
      </p>
    </Topic>

    <Topic title="Resonance and damping">
      <p>
        Harp strings ring until they are stopped. <em>A rest does not mean silence</em>: if the sound must stop, ask for
        damping (<em>étouffez</em>, or the damping sign); where you want it to ring on, write <em>l.v.</em> The Damp button
        here does what the harpist's hands would.
      </p>
      <p>
        The low wire strings ring for many seconds, so fast or thick writing down there turns to mud. The top octave hardly
        sustains at all, so long notes written there die at once.
      </p>
    </Topic>

    <Topic title="Harmonics">
      <p>
        A harmonic sounds an octave above the string that is played and is marked with a small circle. Harpists expect it
        written <em>where it is played</em>; say so in a note, because older scores and some software write the sounding
        pitch.
      </p>
      <p>
        They speak well only in the middle of the harp, roughly C3 to G5 as written. The right hand can play one at a time;
        the left can manage two or three close together. They are quiet: mezzo-forte at most.
      </p>
    </Topic>

    <Topic title="Range, strings and balance">
      <p>
        A concert harp has 47 strings, C1 to G7. The lowest twelve (up to G2) are wire, the middle ones gut, the top octave
        and a half nylon. The lowest C and D, and on many harps the top G, have no pedal: they are tuned by hand before the
        piece and cannot change during it.
      </p>
      <p>
        Harpists count octaves from the top down, starting a new one at each E: middle C is "fourth-octave C", and the
        lowest strings are the seventh octave. Composers' names (C4) and harpists' can differ, so it is worth being clear.
      </p>
      <p>
        The harp is a quiet instrument. Its attack carries but its sustained sound does not, and a full orchestra covers it
        easily. The middle four octaves project best.
      </p>
    </Topic>

    <Topic title="Before you send the part">
      <ul className="checklist">
        <li>Open it in the <em>Score</em> tab and clear what it finds.</li>
        <li>Play it at a keyboard without your little fingers: if you need them, so would the harpist.</li>
        <li>Give the pedal setting at the start, at rehearsal marks and before each glissando.</li>
        <li>Say whether harmonics are written where played, and whether chords are rolled.</li>
        <li>Mark where notes must be damped and where they should ring.</li>
        <li>Send it early. A harp part cannot be sight-read like a piano part: the pedalling has to be worked out first.</li>
        <li>Ask a harpist to look at it. No tool replaces that.</li>
      </ul>
    </Topic>
  </>
)

const LeverGuide = () => (
  <>
    <Topic title="How the levers work" open>
      <p>
        A lever harp also has seven strings to the octave, with red C strings and dark F strings. At the top of each string
        is a small lever. Flipping it up raises <em>that one string</em> by a semitone; other octaves are not affected.
      </p>
      <p>
        The harp is tuned to one key with all the levers down. A string tuned flat can be flat or natural; a string tuned
        natural can be natural or sharp. Nothing else is possible without retuning.
      </p>
    </Topic>

    <Topic title="Tunings and keys">
      <p>
        E♭ major is the usual tuning. With it the harp can play in every key from E♭ major (three flats) round to E major
        (four sharps), and their relative minors. Some players tune in A♭, B♭, F or C instead: each flat removed from the
        tuning loses a flat key and gains a sharp key. Tuned in C, only sharp keys are available.
      </p>
      <p>
        Lever harps come in many sizes, from about 22 to 38 strings. Always ask your player how their harp is tuned and how
        many strings it has. This tool shows a 34-string harp, C2 to A6.
      </p>
    </Topic>

    <Topic title="Changing levers during the music">
      <p>
        Levers are flipped by hand, one at a time, normally with the left hand, which cannot play while it does so. Give it
        a few beats free before the note, and remember the lever has to be flipped back. The string should not be ringing
        when its lever moves.
      </p>
      <p>
        Because each lever moves one string, <em>a lever marking must say which octave</em>. The clearest way is a small
        diamond notehead, without a stem, at the pitch of the string with its new accidental, placed where the lever is
        flipped.
      </p>
      <p>
        Changing a note in every octave means a lever per octave, so change only the octaves the passage uses, and keep real
        key changes for the gaps between sections. The <em>Score</em> tab finds every lever change in a written part and
        the time there is for it, and shows how many the same part would need on each of the usual tunings. The commonest
        mistake is to write as chromatically as for a pedal harp.
      </p>
    </Topic>

    <Topic title="What the hands can do">
      <p>
        As on the pedal harp, players use four fingers of each hand, so at most four notes in a hand, eight in all. An
        octave is a comfortable stretch and a tenth the limit.
      </p>
      <p>
        Strings ring until they are stopped: a rest does not mean silence. Ask for damping when the harmony must clear.
        Quickly repeating one string deadens it; alternate the hands instead.
      </p>
    </Topic>

    <Topic title="Before you send the part">
      <ul className="checklist">
        <li>Open the part in the <em>Score</em> tab and clear what it finds.</li>
        <li>Look at how many lever changes it needs on each tuning, and choose the tuning that needs fewest.</li>
        <li>Make sure the left hand is free for each lever change.</li>
        <li>Play it at a keyboard without your little fingers.</li>
        <li>Say at the head of the part how the harp should be tuned and where the levers start.</li>
        <li>Ask the harpist who will play it: lever harps differ more than pedal harps do.</li>
      </ul>
    </Topic>
  </>
)

function GuidePanel({ mode }: GuidePanelProps) {
  return (
    <div className="panel guide">
      <header className="panel-head">
        <p className="panel-intro">
          The essentials of writing for {mode === 'pedal' ? 'pedal harp' : 'lever harp'}, for composers who do not play it,
          drawn from what harpists ask of composers.
        </p>
      </header>

      <Topic title="Using Harp Lab">
        <p>
          <strong>Have a part already?</strong> Export it from your notation program as MusicXML and open it in{' '}
          <em>Score</em>. Harp Lab works out the {mode === 'pedal' ? 'pedalling' : 'lever changes'}, tells you how long the
          harpist has for each one at your tempo, and lists what the hands cannot manage. Repeats are followed, so what
          going back asks of the harpist is checked too. <em>Play</em> lets you hear the part and watch the{' '}
          {mode === 'pedal' ? 'pedals' : 'levers'} move; a place named in a finding plays from just before it. It can then write the {mode === 'pedal' ? 'pedal' : 'lever'}{' '}
          markings into a copy of your file. A MIDI file from a sequencer works as well, without the spelling or the hands.
        </p>
        <p>
          <strong>Still writing?</strong> Move the {mode === 'pedal' ? 'pedals' : 'levers'}: the staff shows the notes you
          now have, and the strings play them. Drag across the strings for a glissando. <em>Find</em> gives the setting for
          a scale or chord; <em>Check</em> tells you whether the notes of a passage are playable and how to spell them.
        </p>
        <p>
          <strong>Keep a chart.</strong> Add each setting your piece needs to the <em>Chart</em>. It shows what the harpist
          must change between them and flags anything too quick. Everything is saved in this browser, and every change can
          be undone.
        </p>
      </Topic>

      <Topic title="Keyboard">
        <dl className="shortcuts">
          {mode === 'pedal' ? (
            <>
              <dt><kbd>D</kbd> <kbd>C</kbd> <kbd>B</kbd> <kbd>E</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>A</kbd></dt>
              <dd>Move that pedal down a notch (sharper). With <kbd>Shift</kbd>, up a notch (flatter).</dd>
            </>
          ) : (
            <>
              <dt><kbd>C</kbd> <kbd>D</kbd> <kbd>E</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>A</kbd> <kbd>B</kbd></dt>
              <dd>Flip that note's levers in every octave.</dd>
            </>
          )}
          <dt><kbd>←</kbd> <kbd>→</kbd></dt>
          <dd>With the strings in focus, walk along them, playing each one. Hold a key down for a glissando.</dd>
          <dt><kbd>Esc</kbd></dt>
          <dd>Damp the strings.</dd>
          <dt><kbd>Ctrl</kbd> <kbd>Z</kbd></dt>
          <dd>Undo. With <kbd>Shift</kbd>, redo.</dd>
        </dl>
      </Topic>

      {mode === 'pedal' ? <PedalGuide /> : <LeverGuide />}

      <footer className="credits">
        <div className="label">Sounds</div>
        <p>
          Pedal harp: Concert Harp from the Versilian Community Sample Library (CC0). Lever harp:{' '}
          <a href="https://versilian-studios.com/etherealwinds-harp/" target="_blank" rel="noreferrer">Etherealwinds Harp II: Community Edition</a>{' '}
          by Versilian Studios, used under{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>; samples trimmed and converted.
          Accidentals from DejaVu Sans; notation from Noto Music.
        </p>
      </footer>
    </div>
  )
}

export default GuidePanel
