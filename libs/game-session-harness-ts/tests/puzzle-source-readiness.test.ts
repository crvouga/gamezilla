import { expect, test } from 'bun:test';
import { usePuzzleFileGame } from '@libs/game-session-harness-ts/puzzle-file-game';
import { savePuzzleFile } from '@libs/game-session-harness-ts/puzzle-source-ui';
import { fakeProductHarness } from './fake-product-harness';
import { PILE_HEADER, pileSource } from './pile-catalogue-game';

const SOURCE_PLACE = [
  'puzzle-source-missing',
  'puzzle-source-save',
  'puzzle-load-file',
];

type SourceCheck = {
  ready: boolean;
  saved: boolean;
  selected: boolean;
  uploads: number;
  place: 'load' | 'source';
};

function sourceVisible(check: SourceCheck, id: string): boolean {
  if (id === 'puzzle-load-content') return true;
  if (id === 'puzzle-load-source') return check.place === 'load';
  if (id === 'nav-back') return check.place === 'source';
  if (check.place !== 'source') return false;
  if (id === 'puzzle-source-saved') return check.saved;
  if (id === 'puzzle-source-checking') return !check.ready;
  return check.ready && !check.saved && SOURCE_PLACE.includes(id);
}

function sourceTap(check: SourceCheck, id: string): void {
  if (id === 'puzzle-load-source') {
    check.place = 'source';
    return;
  }
  if (id === 'nav-back') {
    check.place = 'load';
    return;
  }
  expect(id).toBe('puzzle-source-save');
  expect(check.place).toBe('source');
  expect(check.selected).toBe(true);
  check.uploads += 1;
  check.saved = true;
}

function sourceUi(check: SourceCheck) {
  return {
    get: (id: string) => ({
      isVisible: async () => sourceVisible(check, id),
      attribute: async (name: string) => {
        if (id !== 'puzzle-load-content') return null;
        if (name === 'data-place') return check.place;
        return name === 'data-stage' ? 'ready' : null;
      },
      text: async () => 'team-puzzles.csv',
      selectFile: async () => {
        expect(check.place).toBe('source');
        check.selected = true;
      },
      tap: async () => sourceTap(check, id),
    }),
  };
}

function sourceFileFixture(): Parameters<typeof usePuzzleFileGame>[1]['file'] {
  return {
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
  };
}

// regression: lichess-upload-before-source-ready
test('saving waits for the source check before selecting and uploading', async () => {
  const check: SourceCheck = {
    ready: false,
    saved: false,
    selected: false,
    uploads: 0,
    place: 'load',
  };
  const harness = fakeProductHarness({
    actors: new Map([['alice', { ui: sourceUi(check) }]]),
    session: {
      scheduler: { virtual: true, starvedAdvances: () => 0 },
      advanceTime: async () => {
        check.ready = true;
      },
      waitForIdle: async () => {},
    },
  });
  usePuzzleFileGame(harness, {
    id: 'pile',
    source: pileSource,
    file: sourceFileFixture(),
  });
  await Promise.resolve(savePuzzleFile.act(harness, 'alice'));
  expect(check.uploads).toBe(1);
  expect(check.saved).toBe(true);
});
