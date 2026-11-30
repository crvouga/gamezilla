import { expect, test } from 'bun:test';
import { usePuzzleFileGame } from '@libs/game-session-harness-ts/puzzle-file-game';
import { savePuzzleFile } from '@libs/game-session-harness-ts/puzzle-source-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { PILE_HEADER, pileSource } from './pile-catalogue-game';

/** The controls each place of the loader holds while the file is missing. */
const SOURCE_PLACE = [
  'puzzle-source-missing',
  'puzzle-source-save',
  'puzzle-load-file',
];

// regression: lichess-upload-before-source-ready
test('saving waits for the source check before selecting and uploading', async () => {
  let ready = false;
  let saved = false;
  let selected = false;
  let uploads = 0;
  let place: 'load' | 'source' = 'load';
  const visible = (id: string): boolean => {
    if (id === 'puzzle-load-content') return true;
    if (id === 'puzzle-load-source') return place === 'load';
    if (id === 'nav-back') return place === 'source';
    if (place !== 'source') return false;
    if (id === 'puzzle-source-saved') return saved;
    if (id === 'puzzle-source-checking') return !ready;
    return ready && !saved && SOURCE_PLACE.includes(id);
  };
  const ui = {
    get: (id: string) => ({
      isVisible: async () => visible(id),
      attribute: async (name: string) => {
        if (id !== 'puzzle-load-content') return null;
        if (name === 'data-place') return place;
        return name === 'data-stage' ? 'ready' : null;
      },
      text: async () => 'team-puzzles.csv',
      selectFile: async () => {
        expect(place).toBe('source');
        selected = true;
      },
      tap: async () => {
        if (id === 'puzzle-load-source') {
          place = 'source';
          return;
        }
        if (id === 'nav-back') {
          place = 'load';
          return;
        }
        expect(id).toBe('puzzle-source-save');
        expect(place).toBe('source');
        expect(selected).toBe(true);
        uploads += 1;
        saved = true;
      },
    }),
  };
  const harness = {
    actors: new Map([['alice', { ui }]]),
    session: {
      scheduler: { virtual: true, starvedAdvances: () => 0 },
      advanceTime: async () => {
        ready = true;
      },
      waitForIdle: async () => {},
    },
  } as unknown as ProductHarness;
  usePuzzleFileGame(harness, {
    id: 'pile',
    source: pileSource,
    file: {
      header: PILE_HEADER,
      puzzles: () => [
        'a,pile:9:white,take1,1400,',
        'b,pile:8:white,take1,1400,',
        'c,pile:7:white,take1,1400,',
      ],
      brokenUpdates: () => [
        'a,pile:9:white,bad,1400,',
        'b,pile:8:white,bad,1400,',
        'c,pile:7:white,bad,1400,',
      ],
      broken: (index) => `bad-${String(index)},pile:9:white,bad,1400,`,
      copy: (line, copy) => `copy-${String(copy)}${line}`,
      notAPuzzleFile: 'not a pile file',
    },
  });
  await Promise.resolve(savePuzzleFile.act(harness, 'alice'));
  expect(uploads).toBe(1);
  expect(saved).toBe(true);
});
