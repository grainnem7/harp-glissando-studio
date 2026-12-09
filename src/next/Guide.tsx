import { useEffect, useRef } from 'react'
import { HarpMode } from '../types'

interface GuideProps {
  harp: HarpMode
  onClose: () => void
}

/** How to use the workspace, and the little about the harp that it takes for granted. */
function Guide({ harp, onClose }: GuideProps) {
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="s-drawer" role="dialog" aria-label="Guide">
      <div className="s-drawer-head">
        <h2>Guide</h2>
        <button ref={close} className="s-icon" onClick={onClose} aria-label="Close the guide" title="Close (Esc)">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </button>
      </div>

      {harp === 'pedal' ? (
        <>
          <p>
            A pedal harp has seven pedals, one for each note name. Each makes that note flat, natural or sharp in every octave at once.
            A pedal stays where it is put until a foot moves it, so the hard part of writing for harp is knowing how the pedals stand at every point of the piece.
            The chart keeps that for you.
          </p>

          <h3>Working through a piece</h3>
          <ol>
            <li><b>Start.</b> Set the notes the harp begins with: choose ♭, ♮ or ♯ under each note on the staff. The pedals follow.</li>
            <li><b>Next pedal change.</b> When a note has to change, press this, at the end of the chart, and change the note there. Say which bar it is if you like.</li>
            <li><b>Read the chart.</b> Each setting shows all seven pedals, the ones that move there marked, and what that asks of the feet.</li>
            <li><b>Take it with you.</b> Print the chart, or copy a setting into your score as a diagram or as text.</li>
          </ol>

          <h3>The pedal diagram</h3>
          <p>
            Left of the upright are the left foot's pedals, D C B; right of it the right foot's, E F G A.
            A mark above the line is flat, across the line natural, below it sharp. The pedals on the page are the same diagram, and can be moved there too.
          </p>

          <h3>What the feet can do</h3>
          <p>
            Each foot moves one pedal at a time, and the two feet can move together. So one pedal for each foot is quick;
            two for the same foot need about a beat each; three or more need a rest, or have to be started earlier.
            The chart marks the last two with a dot.
          </p>

          <h3>Two notes on one string</h3>
          <p>
            Each string gives one note at a time, so C and C♯ cannot both come from the C string. One of them can often be played on a neighbour:
            C as B♯, or C♯ as D♭. Under <b>Key, scale or notes</b>, type the notes a passage needs and the harp is set for them that way,
            with the names it used. Nothing is called impossible until those have been tried.
          </p>

          <h3>Glissando</h3>
          <p>
            A glissando sounds every string it crosses, so the harp has to be set with nothing else on it. <b>Key, scale or notes</b> has
            the usual ones ready (whole-tone, pentatonic, the chords), and will work one out from any notes you type.
          </p>
        </>
      ) : (
        <>
          <p>
            A lever harp has a lever on every string. Up, it makes that one string a semitone higher; other octaves are not changed.
            The harp is tuned with every lever down, most often in E♭, and the levers then give the keys with fewer flats and more sharps.
          </p>

          <h3>Working through a piece</h3>
          <ol>
            <li><b>Tuning and key.</b> Choose how the harp is tuned, and the key the piece starts in. The key sets every lever.</li>
            <li><b>Next lever change.</b> When a note has to change, press this, at the end of the chart.</li>
            <li><b>Move a lever.</b> Click a lever, or its note: that string and no other. <b>In every octave</b>, under the strings, moves a note everywhere at once.</li>
            <li><b>Read the chart.</b> Each setting is written as a harpist would mark it: the key signature, a diamond for each string whose lever moves.</li>
          </ol>

          <h3>What the hand can do</h3>
          <p>
            Levers are moved by hand, usually the left, one at a time, and that hand cannot play while it does so.
            One lever in a rest is easy. Several at once need time: the chart marks those with a dot.
          </p>

          <h3>Keys, modes and scales</h3>
          <p>
            <b>Key</b> lists the major and minor keys the harp can be set to as it is tuned. <b>Modes and other scales</b>, under the list, has the rest.
            A tonic shown faintly is one this harp cannot give in that scale; choose it and you are told which tuning could.
          </p>

          <h3>A key, and strings set apart from it</h3>
          <p>
            A key you choose stays the key of that setting. Any string you then move on its own is written out singly, at its own pitch, as an exception to it.
          </p>
        </>
      )}

      <h3>Going back to an earlier setting</h3>
      <p>
        {harp === 'pedal'
          ? 'A pedal stays where it is put. Change one at an earlier setting and the settings after it follow, as far as one that moves that pedal itself, or one you set for a key or for the notes of a passage: that one keeps what it was set to.'
          : 'A lever stays where it is put. Move one at an earlier setting and the settings after it follow, as far as one that moves that lever itself, or one you set to a key of its own: that one keeps its key.'}
      </p>

      <h3>Keyboard</h3>
      <ul>
        <li><kbd>Ctrl</kbd> <kbd>Z</kbd> undoes, <kbd>Ctrl</kbd> <kbd>Y</kbd> redoes.</li>
        <li><kbd>←</kbd> <kbd>→</kbd> move along the chart when a setting has the focus.</li>
        {harp === 'pedal'
          ? <li><kbd>↑</kbd> <kbd>↓</kbd> move a pedal that has the focus.</li>
          : <li><kbd>←</kbd> <kbd>→</kbd> also move along the strings, and <kbd>Enter</kbd> moves a lever.</li>}
      </ul>

      <p className="s-guide-foot">
        The earlier Harp Lab, with the whole instrument on screen and its Find and Check tools, is <a href="?classic">still here</a>.
      </p>
    </div>
  )
}

export default Guide
