import type { Samples, TonePartial } from './dsp';
import { additive, filter, glide, mix, noiseBurst, scale } from './dsp';

const SEMITONES_PER_OCTAVE = 12;
const REFERENCE_A4_HZ = 440;
const NOTE_OFFSETS: Readonly<Record<string, number>> = {
  C: -9,
  'C#': -8,
  D: -7,
  Eb: -6,
  E: -5,
  F: -4,
  'F#': -3,
  G: -2,
  'G#': -1,
  A: 0,
  Bb: 1,
  B: 2,
};

export function noteHz(name: string): number {
  const match = /^([A-G](?:#|b)?)(\d)$/.exec(name);
  const letter = match?.[1] ?? 'A';
  const octave = Number(match?.[2] ?? '4');
  const offset =
    (NOTE_OFFSETS[letter] ?? 0) + (octave - 4) * SEMITONES_PER_OCTAVE;
  return REFERENCE_A4_HZ * 2 ** (offset / SEMITONES_PER_OCTAVE);
}

export type ToneVoice = {
  readonly frequencyHz: number;
  readonly durationMs: number;
  readonly decayMs: number;
  readonly brightness: number;
};

function barPartials(voice: ToneVoice): readonly TonePartial[] {
  return [
    { ratio: 1, gain: 1, decayMs: voice.decayMs },
    { ratio: 4, gain: 0.3 * voice.brightness, decayMs: voice.decayMs * 0.35 },
    {
      ratio: 9.9,
      gain: 0.08 * voice.brightness ** 2,
      decayMs: voice.decayMs * 0.12,
    },
  ];
}

export function bar(voice: ToneVoice, seed: number): Samples {
  const body = additive({
    frequencyHz: voice.frequencyHz,
    partials: barPartials(voice),
    durationMs: voice.durationMs,
    attackMs: 0.8,
  });
  const contact = filter(
    noiseBurst({ durationMs: 12, decayMs: 1.6, seed }),
    'bandpass',
    Math.min(5200, voice.frequencyHz * 5),
    1.2
  );
  return mix([
    { samples: body, offsetMs: 0, gain: 1 },
    { samples: contact, offsetMs: 0, gain: 0.18 * voice.brightness },
  ]);
}

function bellPartials(voice: ToneVoice): readonly TonePartial[] {
  return [
    { ratio: 1, gain: 1, decayMs: voice.decayMs },
    {
      ratio: 2.756,
      gain: 0.34 * voice.brightness,
      decayMs: voice.decayMs * 0.6,
    },
    {
      ratio: 5.404,
      gain: 0.16 * voice.brightness,
      decayMs: voice.decayMs * 0.34,
    },
    {
      ratio: 8.933,
      gain: 0.06 * voice.brightness,
      decayMs: voice.decayMs * 0.18,
    },
  ];
}

export function bell(voice: ToneVoice): Samples {
  return additive({
    frequencyHz: voice.frequencyHz,
    partials: bellPartials(voice),
    durationMs: voice.durationMs,
    attackMs: 1.2,
  });
}

export function softTone(voice: ToneVoice): Samples {
  return additive({
    frequencyHz: voice.frequencyHz,
    partials: [
      { ratio: 1, gain: 1, decayMs: voice.decayMs },
      { ratio: 2, gain: 0.22 * voice.brightness, decayMs: voice.decayMs * 0.7 },
      { ratio: 3, gain: 0.07 * voice.brightness, decayMs: voice.decayMs * 0.4 },
    ],
    durationMs: voice.durationMs,
    attackMs: 6,
  });
}

export type KeyVoice = {
  readonly bodyHz: number;
  readonly durationMs: number;
  readonly seed: number;
};

export function thock(voice: KeyVoice): Samples {
  const body = glide({
    fromHz: voice.bodyHz * 1.9,
    toHz: voice.bodyHz,
    glideMs: 14,
    durationMs: voice.durationMs,
    decayMs: voice.durationMs / 3.2,
    attackMs: 0.4,
  });
  const surface = filter(
    noiseBurst({ durationMs: 10, decayMs: 1.3, seed: voice.seed }),
    'lowpass',
    2600
  );
  return mix([
    { samples: body, offsetMs: 0, gain: 1 },
    { samples: surface, offsetMs: 0, gain: 0.32 },
  ]);
}

export function tick(seed: number, brightnessHz: number): Samples {
  const edge = filter(
    noiseBurst({ durationMs: 14, decayMs: 1.1, seed }),
    'highpass',
    brightnessHz
  );
  const ping = additive({
    frequencyHz: brightnessHz * 0.7,
    partials: [{ ratio: 1, gain: 1, decayMs: 4 }],
    durationMs: 18,
    attackMs: 0.2,
  });
  return mix([
    { samples: edge, offsetMs: 0, gain: 1 },
    { samples: ping, offsetMs: 0, gain: 0.22 },
  ]);
}

export type FeltVoice = {
  readonly thumpHz: number;
  readonly durationMs: number;
  readonly softness: number;
  readonly seed: number;
};

export function felt(voice: FeltVoice): Samples {
  const thump = glide({
    fromHz: voice.thumpHz * 1.5,
    toHz: voice.thumpHz,
    glideMs: 22,
    durationMs: voice.durationMs,
    decayMs: voice.durationMs / 3,
    attackMs: 1.2,
  });
  const cloth = filter(
    noiseBurst({
      durationMs: voice.durationMs,
      decayMs: voice.durationMs / 5,
      seed: voice.seed,
    }),
    'lowpass',
    voice.softness
  );
  return mix([
    { samples: thump, offsetMs: 0, gain: 1 },
    { samples: cloth, offsetMs: 0, gain: 0.55 },
  ]);
}

export type SweepVoice = {
  readonly centerHz: number;
  readonly durationMs: number;
  readonly peakAtMs: number;
  readonly seed: number;
};

export function air(voice: SweepVoice): Samples {
  const raw = noiseBurst({
    durationMs: voice.durationMs,
    decayMs: voice.durationMs * 4,
    seed: voice.seed,
  });
  const shaped = filter(raw, 'bandpass', voice.centerHz, 1.6);
  const output = new Float32Array(shaped.length);
  const peakIndex = Math.max(1, Math.round((voice.peakAtMs / 1000) * 44100));
  for (let index = 0; index < shaped.length; index += 1) {
    const rise = Math.min(1, index / peakIndex);
    const fall = Math.max(
      0,
      1 - Math.max(0, index - peakIndex) / (shaped.length - peakIndex)
    );
    output[index] = (shaped[index] ?? 0) * rise * fall;
  }
  return scale(output, 1);
}
