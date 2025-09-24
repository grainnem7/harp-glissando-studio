#!/usr/bin/env node

// This script generates synthetic harp samples with improved physical modeling
// Run with: node scripts/generateSamples.cjs

const fs = require('fs');
const path = require('path');

// Improved harp sample generator using physical modeling principles
function generateHarpSample(frequency, duration, sampleRate = 44100, harpType = 'concert') {
  const numSamples = Math.floor(sampleRate * duration);
  const samples = new Float32Array(numSamples);

  // Harp-specific parameters based on type
  const isCeltic = harpType === 'celtic';

  // Physical modeling parameters
  const attackTime = isCeltic ? 0.002 : 0.003;  // Celtic has slightly faster attack
  const decayFactor = isCeltic ? 3.5 : 2.8;     // Celtic decays faster
  const brightness = isCeltic ? 0.7 : 0.85;     // Celtic is less bright
  const inharmonicity = 0.0003;                 // Slight inharmonicity for realism

  // Generate samples
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Complex envelope modeling the pluck and resonance
    let envelope;
    if (t < attackTime) {
      // Sharp attack phase
      envelope = Math.pow(t / attackTime, 0.5);
    } else {
      // Complex decay with multiple resonance modes
      const decayTime = t - attackTime;
      const primaryDecay = Math.exp(-decayTime * decayFactor);
      const secondaryResonance = 0.3 * Math.exp(-decayTime * (decayFactor * 0.5)) * Math.sin(2 * Math.PI * 3 * decayTime);
      const bodyResonance = 0.15 * Math.exp(-decayTime * (decayFactor * 0.3)) * Math.sin(2 * Math.PI * 1.5 * decayTime);
      envelope = primaryDecay + secondaryResonance * primaryDecay + bodyResonance * primaryDecay;
    }

    // Add slight amplitude modulation for "life"
    envelope *= (1 + 0.02 * Math.sin(2 * Math.PI * 6 * t));

    // Harmonic generation with inharmonicity
    let signal = 0;
    const numHarmonics = frequency < 200 ? 12 : (frequency < 500 ? 8 : 6);

    for (let h = 1; h <= numHarmonics; h++) {
      // Calculate inharmonic frequency
      const harmonicFreq = frequency * h * Math.sqrt(1 + inharmonicity * h * h);

      // Amplitude rolloff for higher harmonics
      let harmonicAmp;
      if (h === 1) {
        harmonicAmp = 1.0;
      } else if (h === 2) {
        harmonicAmp = 0.6 * brightness;
      } else if (h === 3) {
        harmonicAmp = 0.35 * brightness;
      } else if (h === 4) {
        harmonicAmp = 0.25 * brightness;
      } else if (h === 5) {
        harmonicAmp = 0.15 * Math.pow(brightness, 1.5);
      } else {
        harmonicAmp = (0.1 / (h - 4)) * Math.pow(brightness, 2);
      }

      // Add slight phase randomization for naturalness
      const phaseOffset = (h > 1) ? Math.random() * 0.1 : 0;

      // Apply frequency-dependent damping (higher frequencies decay faster)
      const freqDamping = Math.exp(-t * h * 0.5);

      signal += harmonicAmp * freqDamping * Math.sin(2 * Math.PI * harmonicFreq * t + phaseOffset);
    }

    // Add subtle noise component for attack realism
    if (t < 0.01) {
      const noiseLevel = 0.02 * (1 - t / 0.01);
      signal += noiseLevel * (Math.random() - 0.5);
    }

    // Apply the envelope
    samples[i] = envelope * signal * 0.3; // Scale down to prevent clipping
  }

  // Apply subtle high-frequency damping filter (simple moving average)
  const filterWindow = 3;
  for (let i = filterWindow; i < numSamples - filterWindow; i++) {
    let sum = 0;
    for (let j = -filterWindow; j <= filterWindow; j++) {
      sum += samples[i + j];
    }
    samples[i] = sum / (2 * filterWindow + 1);
  }

  return samples;
}

// Convert samples to WAV format
function samplesToWav(samples, sampleRate = 44100) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // WAV header
  const writeString = (offset, string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  // Convert float samples to 16-bit PCM
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample * 0x7FFF, true);
    offset += 2;
  }

  return Buffer.from(buffer);
}

// Note frequencies (A4 = 440 Hz)
const noteFrequencies = {
  'C1': 32.70, 'F1': 43.65,
  'C2': 65.41, 'E2': 82.41, 'F2': 87.31, 'G2': 98.00, 'A2': 110.00,
  'C3': 130.81, 'E3': 164.81, 'G3': 196.00,
  'C4': 261.63, 'E4': 329.63, 'G4': 392.00,
  'C5': 523.25, 'E5': 659.25, 'G5': 783.99,
  'C6': 1046.50, 'E6': 1318.51,
  'C7': 2093.00
};

// Celtic harp samples (lighter, shorter)
const celticNotes = ['C2', 'E2', 'G2', 'C3', 'E3', 'G3', 'C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6'];

// Concert harp samples (fuller range)
const concertNotes = ['C1', 'F1', 'C2', 'F2', 'A2', 'C3', 'E3', 'G3', 'C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'C7'];

// Ensure directories exist
const celticDir = path.join(__dirname, '../public/audio/harp/celtic');
const concertDir = path.join(__dirname, '../public/audio/harp/concert');

if (!fs.existsSync(celticDir)) {
  fs.mkdirSync(celticDir, { recursive: true });
}
if (!fs.existsSync(concertDir)) {
  fs.mkdirSync(concertDir, { recursive: true });
}

console.log('Generating improved Celtic Harp samples with physical modeling...');
celticNotes.forEach(note => {
  if (noteFrequencies[note]) {
    const samples = generateHarpSample(noteFrequencies[note], 3, 44100, 'celtic'); // 3 second samples
    const wavBuffer = samplesToWav(samples);
    const filePath = path.join(celticDir, `${note}.wav`);
    fs.writeFileSync(filePath, wavBuffer);
    console.log(`Created: ${filePath}`);
  }
});

console.log('\nGenerating improved Concert Harp samples with physical modeling...');
concertNotes.forEach(note => {
  if (noteFrequencies[note]) {
    const samples = generateHarpSample(noteFrequencies[note], 4, 44100, 'concert'); // 4 second samples
    const wavBuffer = samplesToWav(samples);
    const filePath = path.join(concertDir, `${note}.wav`);
    fs.writeFileSync(filePath, wavBuffer);
    console.log(`Created: ${filePath}`);
  }
});

console.log('\nImproved sample generation complete!');
console.log('Note: Using physical modeling for more realistic harp sound.');
console.log('The samples now include:');
console.log('  - Complex harmonic structure with inharmonicity');
console.log('  - Realistic attack and decay characteristics');
console.log('  - Body resonances and subtle modulations');
console.log('  - Frequency-dependent damping');
console.log('For best quality, these can still be replaced with real harp samples.');