import manifestJson from './manifest.json';
import type { SoundManifest, SoundManifestEntry } from './manifest-types';
import { SONIC_LAYER_NAMES } from './sonic-identity';

type FieldCheck = (value: unknown) => boolean;

const isString: FieldCheck = (value) => typeof value === 'string';
const isFiniteNumber: FieldCheck = (value) =>
  typeof value === 'number' && Number.isFinite(value);
const isStringArray: FieldCheck = (value) =>
  Array.isArray(value) && value.every(isString);
const isLayer: FieldCheck = (value) =>
  SONIC_LAYER_NAMES.some((layer) => layer === value);
const isStatus: FieldCheck = (value) =>
  value === 'active' || value === 'planned';

const ENTRY_FIELD_CHECKS = {
  id: isString,
  category: isString,
  filename: isString,
  durationMs: isFiniteNumber,
  tags: isStringArray,
  volume: isFiniteNumber,
  license: isString,
  attribution: isString,
  sourceUrl: isString,
  sourceFile: isString,
  intendedUsage: isString,
  layer: isLayer,
  peakDecibels: isFiniteNumber,
  loudnessDecibels: isFiniteNumber,
  status: isStatus,
} satisfies Record<keyof SoundManifestEntry, FieldCheck>;

function isSoundManifestEntry(value: unknown): value is SoundManifestEntry {
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(ENTRY_FIELD_CHECKS).every(([key, check]) =>
    check(Reflect.get(value, key))
  );
}

function parseSoundManifest(value: unknown): SoundManifest {
  if (!Array.isArray(value) || !value.every(isSoundManifestEntry)) {
    throw new Error('sounds: manifest.json does not match the sound manifest');
  }
  return value;
}

export const soundManifest: SoundManifest = parseSoundManifest(manifestJson);
