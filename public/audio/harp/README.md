# Harp Sample Files

This directory contains audio samples for the dual harp system.

## Directory Structure

```
audio/harp/
├── celtic/     # Celtic harp samples for Lever Harp mode
│   ├── C2.ogg
│   ├── E2.ogg
│   ├── G2.ogg
│   ├── C3.ogg
│   ├── E3.ogg
│   ├── G3.ogg
│   ├── C4.ogg
│   ├── E4.ogg
│   ├── G4.ogg
│   ├── C5.ogg
│   ├── E5.ogg
│   ├── G5.ogg
│   └── C6.ogg
│
└── concert/    # Concert harp samples for Pedal Harp mode
    ├── C1.ogg
    ├── F1.ogg
    ├── C2.ogg
    ├── F2.ogg
    ├── A2.ogg
    ├── C3.ogg
    ├── E3.ogg
    ├── G3.ogg
    ├── C4.ogg
    ├── E4.ogg
    ├── G4.ogg
    ├── C5.ogg
    ├── E5.ogg
    ├── G5.ogg
    ├── C6.ogg
    ├── E6.ogg
    └── C7.ogg
```

## Sample Sources

### Celtic Harp (Lever Harp)
- **Source**: Polyphone SoundFont "Celtic Harp (Haug Harp)"
- **Download**: https://www.polyphone.io/en/soundfonts/plucked-strings/557-celtic-harp-haug-harp-soundfont
- **Character**: Folkier, lighter timbre

### Concert Harp (Pedal Harp)
- **Source**: FreePats "Concert Harp"
- **Download**: https://freepats.zenvoid.org/OrchestralStrings/harp.html
- **Character**: Rich, orchestral tone

## Converting SF2 to OGG

To convert SoundFont files to individual samples:

1. Download the SF2 files from the sources above
2. Use a tool like Polyphone or FluidSynth to extract individual samples
3. Export as OGG files (better compression than WAV for web use)
4. Name them according to the note (e.g., C3.ogg, E4.ogg)
5. Place in the appropriate directory (celtic/ or concert/)

## Fallback System

If samples are not present, the application will automatically fall back to a synthetic harp sound using Tone.js PolySynth. This ensures the app works even without the sample files.

## Note

The system uses Tone.Sampler which can interpolate between provided samples, so you don't need a sample for every single note. The samples listed above provide good coverage across the harp range.