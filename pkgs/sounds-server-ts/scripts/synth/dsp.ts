export const SAMPLE_RATE = 44100;

export type Samples = Float32Array;

const NYQUIST_MARGIN = 0.9;
const LOUDNESS_WINDOW_MS = 200;

export function samplesFor(milliseconds: number): number {
  return Math.max(1, Math.round((milliseconds * SAMPLE_RATE) / 1000));
}

export function millisecondsFor(sampleCount: number): number {
  return (sampleCount * 1000) / SAMPLE_RATE;
}

export function blank(milliseconds: number): Samples {
  return new Float32Array(samplesFor(milliseconds));
}

export function sampleAt(samples: Samples, index: number): number {
  return samples[index] ?? 0;
}

export function decibelsToGain(decibels: number): number {
  return 10 ** (decibels / 20);
}

export function gainToDecibels(gain: number): number {
  return 20 * Math.log10(Math.max(gain, 1e-9));
}

export function createNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return (((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

export type TonePartial = {
  readonly ratio: number;
  readonly gain: number;
  readonly decayMs: number;
};

export type AdditiveTone = {
  readonly frequencyHz: number;
  readonly partials: readonly TonePartial[];
  readonly durationMs: number;
  readonly attackMs: number;
};

function attackRamp(seconds: number, attackSeconds: number): number {
  return attackSeconds <= 0 ? 1 : Math.min(1, seconds / attackSeconds);
}

function renderPartial(
  tone: AdditiveTone,
  partial: TonePartial,
  output: Samples
): void {
  const frequency = tone.frequencyHz * partial.ratio;
  if (frequency >= (SAMPLE_RATE / 2) * NYQUIST_MARGIN) return;
  const angular = (2 * Math.PI * frequency) / SAMPLE_RATE;
  const decaySeconds = partial.decayMs / 1000;
  const attackSeconds = tone.attackMs / 1000;
  for (let index = 0; index < output.length; index += 1) {
    const seconds = index / SAMPLE_RATE;
    const envelope =
      Math.exp(-seconds / decaySeconds) * attackRamp(seconds, attackSeconds);
    output[index] =
      sampleAt(output, index) +
      partial.gain * envelope * Math.sin(angular * index);
  }
}

export function additive(tone: AdditiveTone): Samples {
  const output = blank(tone.durationMs);
  for (const partial of tone.partials) {
    renderPartial(tone, partial, output);
  }
  return output;
}

export type GlideTone = {
  readonly fromHz: number;
  readonly toHz: number;
  readonly glideMs: number;
  readonly durationMs: number;
  readonly decayMs: number;
  readonly attackMs: number;
};

export function glide(tone: GlideTone): Samples {
  const output = blank(tone.durationMs);
  const glideSeconds = tone.glideMs / 1000;
  const decaySeconds = tone.decayMs / 1000;
  const attackSeconds = tone.attackMs / 1000;
  let phase = 0;
  for (let index = 0; index < output.length; index += 1) {
    const seconds = index / SAMPLE_RATE;
    const progress = Math.min(1, seconds / glideSeconds);
    const eased = 1 - (1 - progress) ** 3;
    const frequency = tone.fromHz + (tone.toHz - tone.fromHz) * eased;
    phase += (2 * Math.PI * frequency) / SAMPLE_RATE;
    output[index] =
      Math.sin(phase) *
      Math.exp(-seconds / decaySeconds) *
      attackRamp(seconds, attackSeconds);
  }
  return output;
}

export type NoiseBurst = {
  readonly durationMs: number;
  readonly decayMs: number;
  readonly seed: number;
};

export function noiseBurst(burst: NoiseBurst): Samples {
  const output = blank(burst.durationMs);
  const noise = createNoise(burst.seed);
  const decaySeconds = burst.decayMs / 1000;
  for (let index = 0; index < output.length; index += 1) {
    output[index] = noise() * Math.exp(-index / SAMPLE_RATE / decaySeconds);
  }
  return output;
}

export type FilterKind = 'lowpass' | 'highpass' | 'bandpass';

type BiquadCoefficients = {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
};

function biquadCoefficients(
  kind: FilterKind,
  cutoffHz: number,
  quality: number
): BiquadCoefficients {
  const omega =
    (2 * Math.PI * Math.min(cutoffHz, SAMPLE_RATE * 0.45)) / SAMPLE_RATE;
  const alpha = Math.sin(omega) / (2 * quality);
  const cosine = Math.cos(omega);
  const a0 = 1 + alpha;
  const shape = {
    lowpass: { b0: (1 - cosine) / 2, b1: 1 - cosine, b2: (1 - cosine) / 2 },
    highpass: { b0: (1 + cosine) / 2, b1: -(1 + cosine), b2: (1 + cosine) / 2 },
    bandpass: { b0: alpha, b1: 0, b2: -alpha },
  }[kind];
  return {
    b0: shape.b0 / a0,
    b1: shape.b1 / a0,
    b2: shape.b2 / a0,
    a1: (-2 * cosine) / a0,
    a2: (1 - alpha) / a0,
  };
}

export function filter(
  input: Samples,
  kind: FilterKind,
  cutoffHz: number,
  quality = Math.SQRT1_2
): Samples {
  const { b0, b1, b2, a1, a2 } = biquadCoefficients(kind, cutoffHz, quality);
  const output = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < input.length; index += 1) {
    const x0 = sampleAt(input, index);
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    output[index] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return output;
}

export type Layer = {
  readonly samples: Samples;
  readonly offsetMs: number;
  readonly gain: number;
};

export function mix(layers: readonly Layer[]): Samples {
  const lengths = layers.map(
    (layer) => samplesFor(layer.offsetMs) - 1 + layer.samples.length
  );
  const output = new Float32Array(Math.max(1, ...lengths));
  for (const layer of layers) {
    const start = samplesFor(layer.offsetMs) - 1;
    for (let index = 0; index < layer.samples.length; index += 1) {
      output[start + index] =
        sampleAt(output, start + index) +
        sampleAt(layer.samples, index) * layer.gain;
    }
  }
  return output;
}

export function peakOf(samples: Samples): number {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    peak = Math.max(peak, Math.abs(sampleAt(samples, index)));
  }
  return peak;
}

export function windowedRms(samples: Samples): number {
  const windowLength = samplesFor(LOUDNESS_WINDOW_MS);
  const squares = new Float64Array(samples.length + 1);
  for (let index = 0; index < samples.length; index += 1) {
    const value = sampleAt(samples, index);
    squares[index + 1] = (squares[index] ?? 0) + value * value;
  }
  const stride = Math.max(1, Math.floor(windowLength / 8));
  const blockCount = Math.ceil(samples.length / stride);
  let loudest = 0;
  for (let block = 0; block < blockCount; block += 1) {
    const start = block * stride;
    const end = Math.min(samples.length, start + windowLength);
    const energy = (squares[end] ?? 0) - (squares[start] ?? 0);
    loudest = Math.max(loudest, energy / windowLength);
  }
  return Math.sqrt(loudest);
}

export function trimTail(samples: Samples, thresholdDecibels: number): Samples {
  const floor = peakOf(samples) * decibelsToGain(thresholdDecibels);
  let end = 1;
  for (let index = samples.length - 1; index > 0; index -= 1) {
    if (Math.abs(sampleAt(samples, index)) > floor) {
      end = index + 1;
      break;
    }
  }
  return samples.slice(0, end);
}

export function capDuration(samples: Samples, maxMs: number): Samples {
  return samples.slice(0, samplesFor(maxMs));
}

export function scale(samples: Samples, gain: number): Samples {
  const output = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    output[index] = sampleAt(samples, index) * gain;
  }
  return output;
}

export function fadeEdges(
  samples: Samples,
  fadeInMs: number,
  fadeOutMs: number
): Samples {
  const output = Float32Array.from(samples);
  const fadeIn = Math.min(samplesFor(fadeInMs), output.length);
  const fadeOut = Math.min(samplesFor(fadeOutMs), output.length);
  for (let index = 0; index < fadeIn; index += 1) {
    output[index] = sampleAt(output, index) * (index / fadeIn);
  }
  for (let index = 0; index < fadeOut; index += 1) {
    const position = output.length - 1 - index;
    output[position] = sampleAt(output, position) * (index / fadeOut);
  }
  return output;
}

export function softLimit(samples: Samples, ceilingDecibels: number): Samples {
  const ceiling = decibelsToGain(ceilingDecibels);
  const output = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    output[index] = ceiling * Math.tanh(sampleAt(samples, index) / ceiling);
  }
  return output;
}

export type FinishTarget = {
  readonly loudnessDecibels: number;
  readonly ceilingDecibels: number;
  readonly fadeOutMs: number;
};

export function finish(samples: Samples, target: FinishTarget): Samples {
  const blocked = filter(samples, 'highpass', 40);
  const measured = windowedRms(blocked);
  const gain =
    decibelsToGain(target.loudnessDecibels) / Math.max(measured, 1e-9);
  const limited = softLimit(scale(blocked, gain), target.ceilingDecibels);
  return fadeEdges(limited, 0.5, target.fadeOutMs);
}

export function finishLoop(
  samples: Samples,
  target: Omit<FinishTarget, 'fadeOutMs'>
): Samples {
  const blocked = filter(samples, 'highpass', 40);
  const measured = windowedRms(blocked);
  const gain =
    decibelsToGain(target.loudnessDecibels) / Math.max(measured, 1e-9);
  return softLimit(scale(blocked, gain), target.ceilingDecibels);
}

export function toPcm16(samples: Samples): Buffer {
  const buffer = Buffer.alloc(samples.length * 2);
  for (let index = 0; index < samples.length; index += 1) {
    const clamped = Math.max(-1, Math.min(1, sampleAt(samples, index)));
    buffer.writeInt16LE(Math.round(clamped * 32767), index * 2);
  }
  return buffer;
}

export function toWav(samples: Samples): Buffer {
  const data = toPcm16(samples);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
