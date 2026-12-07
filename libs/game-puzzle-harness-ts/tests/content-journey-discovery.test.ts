import { expect, test } from 'bun:test';
import { discoverJourneyContent } from '@libs/game-puzzle-harness-ts/content-journey-discovery';
import { journeyScreensDriver } from './journey-screens-driver';

const EDITION = 'content-published-cc620be7-d4cb-44c0-9da7-7afebdc5395a';

const LIBRARY = ['content-library', 'content-play-packs'];
const MORE = 'content-more-published';
const PLAY = 'game-choice-puzzle-library';

test('discovery opens Play puzzles, then scrolls through later pages before opening the requested edition (regression: live-content-discovery-first-page)', async () => {
  const device = journeyScreensDriver({
    start: 'choices',
    screens: {
      choices: ['game-choices', PLAY],
      'page-1': [...LIBRARY, MORE],
      'page-2': [...LIBRARY, MORE],
      'page-3': [...LIBRARY, EDITION],
      edition: ['content-edition'],
    },
    leads: {
      [`choices:${PLAY}`]: 'page-1',
      [`page-3:${EDITION}`]: 'edition',
    },
    scrolls: {
      'page-1:content-library:down': 'page-2',
      'page-2:content-library:down': 'page-3',
    },
  });
  await discoverJourneyContent(
    { ui: device.ui, timeoutMs: 1_000 },
    'cc620be7-d4cb-44c0-9da7-7afebdc5395a'
  );
  expect(device.taps).toEqual([PLAY, EDITION]);
  expect(device.scrolls).toEqual(['content-library', 'content-library']);
});
