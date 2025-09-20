export interface MEINote {
  pitch: string;
  octave: number;
  duration: string;
  accidental?: 'f' | 's' | 'n';
  tie?: 'i' | 't' | 'm';  // initial, terminal, medial
}

export interface MEIRest {
  duration: string;
}

export interface MEIKeySignature {
  fifths: number; // -7 to 7 (flats to sharps)
}

export interface MEITimeSignature {
  count: number;
  unit: number;
}

export class MEIBuilder {
  private title: string;
  private keySignature: string;
  private timeSignature: { count: string; unit: string };
  private clef: { shape: string; line: string };
  private notes: Array<MEINote | MEIRest>;

  constructor() {
    this.title = 'Harp Score';
    this.keySignature = '0';
    this.timeSignature = { count: '4', unit: '4' };
    this.clef = { shape: 'G', line: '2' };
    this.notes = [];
  }

  setTitle(title: string): MEIBuilder {
    this.title = title;
    return this;
  }

  setKeySignature(keySig: string): MEIBuilder {
    this.keySignature = keySig;
    return this;
  }

  setTimeSignature(count: string, unit: string): MEIBuilder {
    this.timeSignature = { count, unit };
    return this;
  }

  setClef(shape: string, line: string): MEIBuilder {
    this.clef = { shape, line };
    return this;
  }

  addNote(note: MEINote): MEIBuilder {
    this.notes.push(note);
    return this;
  }

  addRest(rest: MEIRest): MEIBuilder {
    this.notes.push(rest);
    return this;
  }

  clearNotes(): MEIBuilder {
    this.notes = [];
    return this;
  }

  build(): string {
    const notesXML = this.notes
      .map(item => {
        if ('pitch' in item) {
          // It's a note
          let noteXML = `<note pname="${item.pitch.toLowerCase()}" oct="${item.octave}" dur="${item.duration}"`;
          if (item.accidental) {
            noteXML += ` accid="${item.accidental}"`;
          }
          if (item.tie) {
            noteXML += ` tie="${item.tie}"`;
          }
          noteXML += '/>';
          return noteXML;
        } else {
          // It's a rest
          return `<rest dur="${item.duration}"/>`;
        }
      })
      .join('\n                  ');

    return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
  <meiHead>
    <fileDesc>
      <titleStmt>
        <title>${this.title}</title>
      </titleStmt>
      <pubStmt>
        <availability>
          <useRestrict>Copyright (c) 2025</useRestrict>
        </availability>
      </pubStmt>
    </fileDesc>
  </meiHead>
  <music>
    <body>
      <mdiv>
        <score>
          <scoreDef>
            <staffGrp>
              <staffDef n="1" lines="5" clef.shape="${this.clef.shape}" clef.line="${this.clef.line}" key.sig="${this.keySignature}" meter.count="${this.timeSignature.count}" meter.unit="${this.timeSignature.unit}"/>
            </staffGrp>
          </scoreDef>
          <section>
            <measure n="1">
              <staff n="1">
                <layer n="1">
                  ${notesXML}
                </layer>
              </staff>
            </measure>
          </section>
        </score>
      </mdiv>
    </body>
  </music>
</mei>`;
  }
}

// Helper function to parse MEI XML and extract notes
export function parseMEINotes(meiXML: string): Array<MEINote | MEIRest> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(meiXML, 'text/xml');
  const notes: Array<MEINote | MEIRest> = [];

  // Find all note elements
  const noteElements = doc.querySelectorAll('note');
  noteElements.forEach(noteEl => {
    const pitch = noteEl.getAttribute('pname');
    const octave = noteEl.getAttribute('oct');
    const duration = noteEl.getAttribute('dur');
    const accidental = noteEl.getAttribute('accid');
    const tie = noteEl.getAttribute('tie');

    if (pitch && octave && duration) {
      const note: MEINote = {
        pitch: pitch.toUpperCase(),
        octave: parseInt(octave),
        duration: duration
      };

      if (accidental) {
        note.accidental = accidental as 'f' | 's' | 'n';
      }

      if (tie) {
        note.tie = tie as 'i' | 't' | 'm';
      }

      notes.push(note);
    }
  });

  // Find all rest elements
  const restElements = doc.querySelectorAll('rest');
  restElements.forEach(restEl => {
    const duration = restEl.getAttribute('dur');
    if (duration) {
      notes.push({ duration });
    }
  });

  return notes;
}

// Helper to convert key signature number to MEI format
export function keySignatureToMEI(fifths: number): string {
  if (fifths === 0) return '0';
  if (fifths > 0) return `${fifths}s`; // sharps
  return `${Math.abs(fifths)}f`; // flats
}

// Helper to get key signature name
export function getKeySignatureName(fifths: number): string {
  const keyNames: { [key: number]: string } = {
    '-7': 'C♭ major',
    '-6': 'G♭ major',
    '-5': 'D♭ major',
    '-4': 'A♭ major',
    '-3': 'E♭ major',
    '-2': 'B♭ major',
    '-1': 'F major',
    '0': 'C major',
    '1': 'G major',
    '2': 'D major',
    '3': 'A major',
    '4': 'E major',
    '5': 'B major',
    '6': 'F♯ major',
    '7': 'C♯ major'
  };
  return keyNames[fifths] || 'C major';
}

// Helper to create a scale in MEI format
export function createScale(
  rootPitch: string,
  rootOctave: number,
  scaleType: 'major' | 'minor' | 'chromatic' = 'major'
): MEINote[] {
  const notes: MEINote[] = [];
  const majorIntervals = [0, 2, 4, 5, 7, 9, 11, 12]; // semitones from root
  const minorIntervals = [0, 2, 3, 5, 7, 8, 10, 12];
  const chromaticIntervals = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const intervals =
    scaleType === 'major' ? majorIntervals :
    scaleType === 'minor' ? minorIntervals :
    chromaticIntervals;

  const pitches = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const rootIndex = pitches.indexOf(rootPitch.toUpperCase());

  intervals.forEach((interval, i) => {
    const pitchIndex = (rootIndex + i) % 7;
    const octaveOffset = Math.floor((rootIndex + i) / 7);

    notes.push({
      pitch: pitches[pitchIndex],
      octave: rootOctave + octaveOffset,
      duration: '4'
    });
  });

  return notes;
}

// Helper to create an arpeggio in MEI format
export function createArpeggio(
  rootPitch: string,
  rootOctave: number,
  chordType: 'major' | 'minor' | 'diminished' | 'augmented' = 'major'
): MEINote[] {
  const notes: MEINote[] = [];
  const intervals: { [key: string]: number[] } = {
    'major': [0, 4, 7],
    'minor': [0, 3, 7],
    'diminished': [0, 3, 6],
    'augmented': [0, 4, 8]
  };

  const pitches = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const rootIndex = pitches.indexOf(rootPitch.toUpperCase());
  const chordIntervals = intervals[chordType];

  // Up and down arpeggio
  const pattern = [...chordIntervals, 12, ...chordIntervals.reverse(), 0];

  pattern.forEach(semitones => {
    const totalSteps = Math.floor(semitones / 2); // Approximate for diatonic
    const pitchIndex = (rootIndex + totalSteps) % 7;
    const octaveOffset = Math.floor((rootIndex + totalSteps) / 7);

    notes.push({
      pitch: pitches[pitchIndex],
      octave: rootOctave + octaveOffset + Math.floor(semitones / 12),
      duration: '8'
    });
  });

  return notes;
}