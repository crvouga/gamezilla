import manifestJson from './manifest.json';
import type { SoundManifest, SoundManifestEntry } from './manifest-types';

const STRING_FIELDS = [
  'id',
  'category',
  'filename',
  'license',
  'attribution',
  'sourceUrl',
  'sourceFile',
  'intendedUsage',
] as const;

const NUMBER_FIELDS = ['durationMs', 'volume'] as const;

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isSoundManifestEntry(value: unknown): value is SoundManifestEntry {
  if (typeof value !== 'object' || value === null) return false;
  const field = (name: string): unknown => Reflect.get(value, name);
  return (
    STRING_FIELDS.every((name) => typeof field(name) === 'string') &&
    NUMBER_FIELDS.every((name) => typeof field(name) === 'number') &&
    isStringArray(field('tags')) &&
    (field('status') === 'active' || field('status') === 'planned')
  );
}

export function parseSoundManifest(value: unknown): SoundManifest {
  if (!Array.isArray(value) || !value.every(isSoundManifestEntry)) {
    throw new Error('sound manifest does not match SoundManifest');
  }
  return value;
}

export const soundManifest = parseSoundManifest(manifestJson);

export function getManifestEntry(id: string) {
  return soundManifest.find((entry) => entry.id === id);
}
