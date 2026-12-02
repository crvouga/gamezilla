import path from 'node:path';

export type CuratedSound = {
  readonly id: string;
  readonly category: string;
  readonly relativePath: string;
  readonly sourceFile: string;
  readonly sourcePack: string;
  readonly sourceUrl: string;
  readonly volume: number;
  readonly tags: readonly string[];
  readonly intendedUsage: string;
};

const KENNEY = 'https://kenney.nl';

export function resolveStagingSource(relativePath: string): string {
  return path.join(
    import.meta.dir,
    '..',
    '.cache',
    'kenney',
    'staging',
    relativePath
  );
}

export const CURATED_SOUNDS: readonly CuratedSound[] = [
  {
    id: 'commerce.coins',
    category: 'commerce',
    relativePath: 'commerce/coins.mp3',
    sourceFile: 'kenney_casino-audio/Audio/chips-handle-1.ogg',
    sourcePack: 'Casino Audio',
    sourceUrl: `${KENNEY}/assets/casino-audio`,
    volume: 1,
    tags: ['coins'],
    intendedUsage: 'Coins collected',
  },
  {
    id: 'commerce.gems',
    category: 'commerce',
    relativePath: 'commerce/gems.mp3',
    sourceFile: 'RPGsounds_Kenney/OGG/metalClick.ogg',
    sourcePack: 'RPG Audio',
    sourceUrl: `${KENNEY}/assets/rpg-audio`,
    volume: 1,
    tags: ['gems'],
    intendedUsage: 'Gems / premium currency',
  },
] as const;

export const ALLOWED_LICENSES = ['CC0-1.0'] as const;

export const KENNEY_ATTRIBUTION = 'Kenney (kenney.nl) — optional credit';
