import manifestJson from './manifest.json';
import type { SoundManifest } from './manifest-types';

export const soundManifest = manifestJson as SoundManifest;

export function getManifestEntry(id: string) {
  return soundManifest.find((entry) => entry.id === id);
}
