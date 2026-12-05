import type { Samples } from './dsp';
import {
  additive,
  blank,
  createNoise,
  filter,
  glide,
  mix,
  noiseBurst,
  SAMPLE_RATE,
  sampleAt,
  samplesFor,
  scale,
} from './dsp';
import { bar, noteHz, softTone } from './voices';

export function cannon(seed: number): Samples {
  const thump = glide({
    fromHz: 158,
    toHz: 38,
    glideMs: 28,
    durationMs: 240,
    decayMs: 78,
    attackMs: 0.6,
  });
  const blast = filter(
    noiseBurst({ durationMs: 120, decayMs: 32, seed }),
    'lowpass',
    920
  );
  const crack = filter(
    noiseBurst({ durationMs: 24, decayMs: 5, seed: seed + 17 }),
    'bandpass',
    2350,
    1.4
  );
  const whistle = glide({
    fromHz: 1620,
    toHz: 560,
    glideMs: 240,
    durationMs: 280,
    decayMs: 95,
    attackMs: 14,
  });
  return mix([
    { samples: thump, offsetMs: 0, gain: 1.0 },
    { samples: blast, offsetMs: 0, gain: 0.72 },
    { samples: crack, offsetMs: 0, gain: 0.42 },
    { samples: whistle, offsetMs: 26, gain: 0.16 },
  ]);
}

function waterWash(
  seed: number,
  durationMs: number,
  centerHz: number
): Samples {
  const raw = noiseBurst({
    durationMs,
    decayMs: durationMs * 0.42,
    seed,
  });
  const shaped = filter(raw, 'bandpass', centerHz, 1.15);
  const output = new Float32Array(shaped.length);
  const attack = Math.max(1, samplesFor(22));
  for (let index = 0; index < shaped.length; index += 1) {
    const rise = Math.min(1, index / attack);
    output[index] = sampleAt(shaped, index) * rise;
  }
  return output;
}

export function splash(seed: number): Samples {
  const plunge = glide({
    fromHz: 520,
    toHz: 148,
    glideMs: 52,
    durationMs: 140,
    decayMs: 42,
    attackMs: 1.5,
  });
  const bubble = glide({
    fromHz: 250,
    toHz: 620,
    glideMs: 65,
    durationMs: 115,
    decayMs: 36,
    attackMs: 3,
  });
  const sprayLow = waterWash(seed, 420, 960);
  const sprayHigh = waterWash(seed + 31, 320, 2450);
  return mix([
    { samples: plunge, offsetMs: 0, gain: 0.85 },
    { samples: bubble, offsetMs: 52, gain: 0.45 },
    { samples: sprayLow, offsetMs: 8, gain: 0.9 },
    { samples: sprayHigh, offsetMs: 16, gain: 0.55 },
  ]);
}

export function blast(seed: number): Samples {
  const boom = glide({
    fromHz: 124,
    toHz: 32,
    glideMs: 52,
    durationMs: 420,
    decayMs: 130,
    attackMs: 0.5,
  });
  const steel = additive({
    frequencyHz: noteHz('D4'),
    partials: [
      { ratio: 1, gain: 0.8, decayMs: 120 },
      { ratio: 2.31, gain: 0.48, decayMs: 74 },
      { ratio: 3.86, gain: 0.24, decayMs: 44 },
      { ratio: 5.14, gain: 0.12, decayMs: 26 },
    ],
    durationMs: 260,
    attackMs: 0.5,
  });
  const rumble = filter(
    noiseBurst({ durationMs: 420, decayMs: 125, seed }),
    'lowpass',
    680
  );
  const debris = filter(
    noiseBurst({ durationMs: 280, decayMs: 70, seed: seed + 43 }),
    'bandpass',
    1850,
    1.1
  );
  return mix([
    { samples: boom, offsetMs: 0, gain: 1.0 },
    { samples: steel, offsetMs: 0, gain: 0.52 },
    { samples: rumble, offsetMs: 0, gain: 0.85 },
    { samples: debris, offsetMs: 10, gain: 0.48 },
  ]);
}

export function sink(seed: number): Samples {
  const primary = blast(seed);
  const secondary = blast(seed + 71);
  const groan = glide({
    fromHz: 220,
    toHz: 62,
    glideMs: 480,
    durationMs: 620,
    decayMs: 240,
    attackMs: 35,
  });
  const submerge = filter(
    noiseBurst({ durationMs: 740, decayMs: 260, seed: seed + 109 }),
    'lowpass',
    520
  );
  return mix([
    { samples: primary, offsetMs: 0, gain: 0.95 },
    { samples: secondary, offsetMs: 145, gain: 0.72 },
    { samples: groan, offsetMs: 120, gain: 0.55 },
    { samples: submerge, offsetMs: 90, gain: 0.65 },
  ]);
}

export function sonar(frequencyHz: number, durationMs: number): Samples {
  const ping = additive({
    frequencyHz,
    partials: [
      { ratio: 1, gain: 1, decayMs: durationMs * 0.36 },
      { ratio: 2, gain: 0.18, decayMs: durationMs * 0.18 },
      { ratio: 3.01, gain: 0.06, decayMs: durationMs * 0.1 },
    ],
    durationMs,
    attackMs: 2.2,
  });
  return mix([
    { samples: ping, offsetMs: 0, gain: 1 },
    { samples: ping, offsetMs: Math.round(durationMs * 0.38), gain: 0.24 },
  ]);
}

function addCircular(
  target: Samples,
  source: Samples,
  offsetMs: number,
  gain: number
): void {
  const total = target.length;
  const start = samplesFor(offsetMs) - 1;
  for (let index = 0; index < source.length; index += 1) {
    const slot = (start + index) % total;
    target[slot] = sampleAt(target, slot) + sampleAt(source, index) * gain;
  }
}

function renderOceanBed(totalSamples: number, seed: number): Samples {
  const raw = new Float32Array(totalSamples);
  const noise = createNoise(seed);
  for (let index = 0; index < totalSamples; index += 1) {
    raw[index] = noise();
  }
  const deep = filter(raw, 'lowpass', 320, 0.7);
  const foam = filter(raw, 'bandpass', 760, 0.9);
  const output = new Float32Array(totalSamples);
  for (let index = 0; index < totalSamples; index += 1) {
    const phase = (2 * Math.PI * index) / totalSamples;
    const swell =
      0.55 + 0.3 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase + 1.1);
    const crest = 0.4 + 0.35 * Math.sin(2 * phase - 0.6);
    output[index] =
      sampleAt(deep, index) * swell * 0.52 +
      sampleAt(foam, index) * crest * 0.12;
  }
  return output;
}

function padChord(notes: readonly string[], durationMs: number): Samples {
  const length = samplesFor(durationMs);
  const output = new Float32Array(length);
  for (const name of notes) {
    const hz = noteHz(name);
    const omega = (2 * Math.PI * hz) / SAMPLE_RATE;
    for (let index = 0; index < length; index += 1) {
      const progress = index / length;
      const envelope = 0.5 - 0.5 * Math.cos(2 * Math.PI * progress);
      const tone =
        Math.sin(omega * index) +
        0.25 * Math.sin(omega * 2 * index) +
        0.08 * Math.sin(omega * 3 * index);
      output[index] = sampleAt(output, index) + tone * envelope;
    }
  }
  return scale(output, 1 / Math.max(1, notes.length));
}

const CHORDS: readonly (readonly string[])[] = [
  ['D2', 'A2', 'F#3'],
  ['B1', 'F#2', 'D3'],
  ['E2', 'B2', 'E3'],
  ['A1', 'E2', 'A2'],
];

const PULSE_NOTES: readonly string[] = [
  'D3',
  'A3',
  'E4',
  'A3',
  'F#4',
  'E4',
  'D4',
  'A3',
  'B2',
  'F#3',
  'D4',
  'F#3',
  'E4',
  'D4',
  'B3',
  'F#3',
  'E3',
  'B3',
  'F#4',
  'B3',
  'E4',
  'D4',
  'B3',
  'A3',
  'A2',
  'E3',
  'A3',
  'D4',
  'E4',
  'D4',
  'A3',
  'E3',
];

export function oceanMusic(durationMs: number, seed: number): Samples {
  const output = blank(durationMs);
  const bed = renderOceanBed(output.length, seed);
  for (let index = 0; index < output.length; index += 1) {
    output[index] = sampleAt(bed, index);
  }
  const barMs = durationMs / CHORDS.length;
  for (let barIndex = 0; barIndex < CHORDS.length; barIndex += 1) {
    const chord = CHORDS[barIndex];
    if (chord === undefined) continue;
    addCircular(output, padChord(chord, barMs * 1.2), barIndex * barMs, 0.24);
  }
  const stepMs = durationMs / PULSE_NOTES.length;
  for (let step = 0; step < PULSE_NOTES.length; step += 1) {
    const note = PULSE_NOTES[step];
    if (note === undefined) continue;
    const accent = step % 4 === 0 ? 0.22 : step % 2 === 0 ? 0.14 : 0.09;
    const mallet = bar(
      {
        frequencyHz: noteHz(note),
        durationMs: 420,
        decayMs: 160,
        brightness: 0.38,
      },
      seed + step * 13
    );
    addCircular(output, mallet, step * stepMs, accent);
  }
  const bassPulse = softTone({
    frequencyHz: noteHz('D3'),
    durationMs: 700,
    decayMs: 260,
    brightness: 0.25,
  });
  addCircular(output, bassPulse, 0, 0.16);
  addCircular(output, bassPulse, durationMs / 2, 0.14);
  addCircular(output, sonar(noteHz('A5'), 520), 3500, 0.055);
  addCircular(output, sonar(noteHz('D6'), 520), 11500, 0.045);
  return output;
}
