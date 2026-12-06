import type { Recipe } from './kit';

export const MUSIC_RECIPES: readonly Recipe[] = [
  {
    id: 'music.battleshipOcean',
    layer: 'music',
    tags: ['music', 'battleship', 'ocean', 'ambience'],
    usage: 'Looping ambient naval soundtrack during Battleship setup and play',
    parts: [
      {
        atMs: 0,
        gain: 1,
        voice: {
          kind: 'oceanMusic',
          durationMs: 16000,
        },
      },
    ],
  },
];
