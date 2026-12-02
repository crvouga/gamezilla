export const SONIC_LAYER_NAMES = [
  'touch',
  'control',
  'feedback',
  'play',
  'message',
  'reward',
] as const;

export type SonicLayer = (typeof SONIC_LAYER_NAMES)[number];

export type SonicLayerSpec = {
  readonly maxDurationMs: number;
  readonly loudnessDecibels: number;
};

export const SONIC_LAYERS: Readonly<Record<SonicLayer, SonicLayerSpec>> = {
  touch: { maxDurationMs: 160, loudnessDecibels: -28 },
  control: { maxDurationMs: 360, loudnessDecibels: -26 },
  feedback: { maxDurationMs: 700, loudnessDecibels: -24 },
  play: { maxDurationMs: 900, loudnessDecibels: -24 },
  message: { maxDurationMs: 1100, loudnessDecibels: -22 },
  reward: { maxDurationMs: 2200, loudnessDecibels: -20 },
};

export function isSonicLayer(value: string): value is SonicLayer {
  return SONIC_LAYER_NAMES.some((name) => name === value);
}

export const SONIC_MASTER = {
  peakCeilingDecibels: -1,
  loudnessToleranceDecibels: 1.5,
  fadeOutMs: 8,
  tailFloorDecibels: -50,
  encoderPaddingMs: 14,
  sampleRateHz: 44100,
} as const;

export const SONIC_KEY = {
  root: 'D',
  scale: 'major-pentatonic',
  notes: ['D', 'E', 'F#', 'A', 'B'],
} as const;

export const SONIC_ORIGINS = ['synthesized', 'recorded'] as const;

export type SonicOrigin = (typeof SONIC_ORIGINS)[number];
