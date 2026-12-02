import type { SonicLayer, SonicOrigin } from './sonic-identity';

export type SoundManifestEntry = {
  readonly id: string;
  readonly category: string;
  readonly filename: string;
  readonly durationMs: number;
  readonly tags: readonly string[];
  readonly volume: number;
  readonly license: string;
  readonly attribution: string;
  readonly sourceUrl: string;
  readonly sourceFile: string;
  readonly intendedUsage: string;
  readonly layer: SonicLayer;
  readonly origin: SonicOrigin;
  readonly peakDecibels: number;
  readonly loudnessDecibels: number;
  readonly status: 'active' | 'planned';
};

export type SoundManifest = readonly SoundManifestEntry[];
