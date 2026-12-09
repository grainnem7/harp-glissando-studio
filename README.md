# Harp Lab

A web tool for composers writing for harp, especially those who do not play it. Set the pedals or levers, hear and see exactly which notes that gives, find the setting for a chord or scale, check whether a passage is playable, and keep a chart of every pedal or lever change in your piece.

Live: https://grainnem7.github.io/harp-glissando-studio/

## What it does

Harp Lab opens on a **chart of the piece**: every pedal or lever setting it needs, in order, with one of them open for work. (The earlier interface, with the whole instrument on screen, is still there: add `?classic` to the address.)

**Keeping track of the pedals (pedal harp)**
- The setting that is open is written as **notes on a staff**. Point at a note and choose ♭, ♮ or ♯ under it; the seven pedals, drawn beside it as the pedal diagram (D C B for the left foot, E F G A for the right), follow. A pedal can also be moved directly.
- **Key, scale or notes** sets the whole harp at once: any key (both spellings where there are two, C♯ major and D♭ major), the modes, whole-tone and pentatonic scales, a chord for a glissando, or **the notes a passage needs**, typed in. Two notes that fall on one string (C and C♯) are shared out among its neighbours (C as B♯), and nothing is called impossible until those spellings have been tried. A setting made for a glissando is watched afterwards: a later change that would put a wrong note in it is flagged.
- **Next pedal change** adds the next setting, which starts as the last one stands. Saying which bar or rehearsal mark it is at is optional.
- For each setting the chart shows the diagram, the pedals that move there, and what that asks of the feet ("one for each foot", "three for the right foot: needs a rest, or start them earlier").
- A pedal stays where it is put, so a change made at an earlier setting carries on into the ones after it, as far as a setting that was set to a key or scale by name, or to the notes of a passage: that one keeps what it was set to.
- **In the part** gives the setting as a pedal diagram and in letters (`D♮ C♯ B♭ | E♭ F♯ G♮ A♮`), to copy into a score (PNG, SVG or text).

**Keeping track of the levers (lever harp)**
- A 34-string lever harp (C2 to A6). Choose how it is tuned (E♭, A♭, B♭, F, C) and the keys that tuning can reach are listed with the levers each raises; modes and other scales are behind one link.
- Every string is written on a grand staff with its own lever beneath it. Click a string to move its lever; that string and no other changes. A small row under the staff moves a note in every octave at once.
- The chart writes each setting as a harpist would mark it: the key signature, the single strings set apart from it at their own pitch, and a diamond for each lever that moves there.

**For both**
- **Scale** (or **Every string**) and **Glissando** play the harp as it is set; the strings along the foot of the page can be plucked or swept.
- Several pieces can be kept, each with its own charts and its own undo history (Ctrl+Z). Everything is saved in the browser.
- **Print** prints the chart, or saves it as a PDF. Light and dark looks; the chart can lie down the side or along the top.
- **Guide**: the essentials of harp writing for non-harpists.

**Checking a written part**
- **Score**: open an example, or a MusicXML file (`.musicxml` or `.mxl`) exported from Dorico, Sibelius, MuseScore or Finale, or a MIDI file (`.mid`) from a sequencer. The file is read in the browser and is not uploaded.
- For **pedal harp** it works out the pedalling for the whole part: the fewest pedal movements, with each one placed where the harpist has time for it and the feet are free, using enharmonic spellings where they buy time (or keeping your spelling, if you ask). A change is called impossible only after every enharmonic spelling of the notes around it has been tried; where a change is possible but hurried, it says if a respelling would take the hurry away. It reports the time the harpist has for each pedal change at the written tempo, changes that pile up on one foot, pedals moved while their strings are still ringing, and notes no setting can provide.
- For **lever harp** it finds every lever that has to be flipped, on which string, with the time there is for it and whether the left hand is free, playing a note on the neighbouring string where that saves a flip there is no time for, and shows how many lever changes the same part would need on each of the usual tunings.
- For both it lists what the hands cannot manage: more than four notes in a hand, stretches beyond a tenth, quickly repeated strings, notes outside the range, the right hand sent too low, harmonics outside the range where they speak.
- Repeats, first and second endings, da capo, dal segno and coda are followed, so the part is checked in the order it is played: what the pedals or levers have to do on going back is found, and anything that differs the second time through is reported as such ("bar 1, 2nd time").
- Where a glissando line is written it says what the pedals would make it sound at that moment. Cue notes are left out.
- A MIDI file says which notes sound but not how they are spelled or which hand plays them: the pedalling is worked out with a free choice of strings (which gives the spelling), and the hands are not checked.
- What was found is shown **on the part itself**: the harp's staves as notation, with the pedal or lever changes written in and every bar that something was found in marked (red for what must be fixed, grey for what is worth a look) and numbered. The findings are listed beside it; choosing one shows where it is, and **Hear it from here** plays the part from the bar before.
- **Play** plays the whole part, each note on the string that would play it.
- The marked part comes in two versions. **With pedal changes** (the default) has every change written under the note it is for. **Without pedal changes** has the opening setting, the settings at rehearsal marks and glissandi, and the respelled notes, for a harpist who prefers to work out the changes; with it goes **Suggested pedalling**, a sheet to print that lists each change by bar, beat and foot, and says in a word where one is hurried or has no time. For lever harp the two versions are with and without lever changes, and the sheet is **Suggested lever changes**.
- **Other ways.** Under the findings is a list of the pedal changes (or lever changes) the check suggests. For any of them, **Other ways** shows what else would serve that passage: a note taken on the neighbouring string (A♭ as G♯), so that a different pedal moves, with what the feet then do and what it costs over the whole piece. **Use this** takes one, and the rest of the part is planned again round it; **Take back** returns to what was suggested.
- **Download marked part** saves a copy of a MusicXML file with the markings written in. For pedal harp: the opening pedal setting (as a pedal diagram and in letters, or either alone), the setting again at rehearsal marks and wherever a glissando begins, each pedal change (right foot above left; between the staves unless you choose under or over them), and the respelled notes. For lever harp: the tuning and the levers that start up, over the first bar, and each lever change with its octave.
- **View marked part** shows that file as notation, on A4 pages, without leaving the app: the harp alone or the whole score, at a staff size you choose (7 mm to begin with). Pedal settings are drawn as pedal diagrams and pedal changes written in letters, right foot above left, on one line between the staves; a lever harp's opening setting is drawn as a little staff with its key signature and the strings set apart from it, and each lever change as a diamond on a staff at the pitch of the string that changes. Every one of these can be dragged to where it should stand, resized (by its corner, or for all at once), switched between drawing and letters, or hidden; Ctrl+Z takes the last change back, and the layout is remembered for that file. **Print or save as PDF** prints exactly those pages, so the marked part can go to a harpist as a PDF. The notes are engraved in the browser by OpenSheetMusicDisplay, so their spacing will differ from your notation program's. **Use as chart** turns the result into the piece's pedal or lever chart.
- Who is taken to be playing can be set (student, professional, virtuoso). Harpists give no single figure for the time a pedal or lever change needs, so these are rules of thumb, not measurements.

**The earlier interface (`?classic`)**
- The whole instrument on screen: 47 strings for the pedal harp (red C, blue F, wire strings in the bass) or 34 for the lever harp, to pluck and sweep, with the pedals or levers beneath them.
- **Plan pedals for me**, **Find** (every setting that sounds a scale or chord), **Check** (whether the harp as set can play a group of notes, also from a MIDI keyboard), sharing a chart as a link, and a layout for phones with the strings filling the screen.

## Development

Requires Node.js 20.19+ (or 22.12+).

```bash
npm install
npm run dev        # Development server
npm run typecheck  # TypeScript
npm run lint       # ESLint
npm test           # Unit tests (pedal solver, lever tunings, score reading and analysis)
npm run check      # All of the above plus a production build
npm run preview    # Serve the production build locally
```

`npm run deploy` runs `npm run check` first and then publishes `dist/` to GitHub Pages, so a failing type check, lint or test blocks the deploy. The same checks run in CI on pull requests.

### Where things are

- `src/theory/harp.ts`: the harp as a pitch machine. Settings, enharmonic doubling, pedal changes, the solver behind Find and Check (it searches all 2187 pedal settings), and the planner that chooses the pedalling for a whole piece.
- `src/theory/levers.ts`: lever harp tunings, the keys each can reach, and lever changes.
- `src/score/`: checking a written part. `musicxml.ts` reads MusicXML (and unzips `.mxl`) and `midi.ts` reads MIDI files; `repeats.ts` puts the bars in the order they are played; `playback.ts` plays a checked part on the instrument; `analyse.ts` plans the pedalling over the whole part and times every change; `analyseLever.ts` does the same for levers; `playing.ts` holds the checks on the hands and the range that both share; `exportMusicXml.ts` writes the markings back into the file; `sheet.ts` lists the suggested changes for the sheet that goes with a part marked without them; `alternatives.ts` works out other ways of pedalling a passage, by pinning a note to a string and planning the part again.
- `src/next/`: the workspace that opens. `Studio.tsx` holds the piece and the page; `PedalChart.tsx` and `LeverChart.tsx` are the chart; `KeySetup.tsx` is the sheet that sets the whole harp at once; `LeverEditor.tsx` the lever page; `ScoreReport.tsx` shows what a check found on the part; `logic.ts` has the rules (how a change carries into later settings, what a change asks of the feet).
- `src/state/piece.ts`: saved pieces and share links. `src/hooks/useUndoable.ts`: undo and redo.
- `src/audio/harpPlayer.ts`: sample playback (two dynamic layers, per-string voices, damping).
- `src/App.tsx` and most of `src/components/` are the earlier interface. `src/components/StringStage.tsx`: the strings, drawn on a canvas, with pointer, touch and keyboard playing.
- `src/components/PedalDeck.tsx`, `LeverDeck.tsx`: the pedals, the lever harp's tuning and keys, and the staves (`Staff.tsx`).
- `src/components/PlanPanel.tsx`, `FinderPanel.tsx`, `CheckerPanel.tsx`, `ScorePanel.tsx`, `GuidePanel.tsx`: the tools. `PrintChart.tsx` is the chart as printed.
- `src/styles/theme.css`: the design system. The interface is monochrome; the instrument (strings and deck) is dark in both themes; a highlighter marks what changes.

### What the score check assumes

The limits it applies (four notes to a hand, a tenth as the widest stretch, the right hand not below G2, harmonics between about C3 and G5, no pedals on the lowest two strings of a concert harp) come from what harpists publish for composers, and are set in `src/score/analyse.ts`, `analyseLever.ts` and `playing.ts`. The time allowed for a pedal or lever change is a rule of thumb with three settings, because harpists do not agree on a figure. A harpist reading the part is still the final check.

### Samples

The sounds in `public/audio/harp/` are built from the original recordings by `scripts/prepareSamples.mjs` (needs ffmpeg); see the comments in that script and `public/audio/harp/README.md` for sources and licences.

### Experimental: webcam mode

Plucking strings by hand tracking is not part of the first release and is switched off. To work on it, set `VITE_ENABLE_WEBCAM=true` in `.env.local`.

## Credits

- Pedal harp samples: Concert Harp from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0).
- Lever harp samples: [Etherealwinds Harp II: Community Edition](https://versilian-studios.com/etherealwinds-harp/) by Versilian Studios, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The samples have been trimmed, levelled and converted to MP3.
- Engraving of marked parts: [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) (BSD 3-Clause), with VexFlow.
- Typefaces: [Geist](https://github.com/vercel/geist-font), [IBM Plex Sans](https://github.com/IBM/plex) and [Source Serif 4](https://github.com/adobe-fonts/source-serif) (SIL Open Font License). Notation glyphs from [Noto Music](https://fonts.google.com/noto/specimen/Noto+Music) (SIL Open Font License). The staves are drawn from Noto Music outlines kept in `src/notation/musicGlyphs.ts`, so they look the same in every browser. The flat, natural and sharp signs in running text are drawn for this project (`scripts/makeAccidentals.py`): the usual ones have hairline strokes that screens render as faint coloured lines at label size.

## License

MIT
