import { expect, test } from 'bun:test';
import { discoverJourneyContent } from '@libs/game-puzzle-harness-ts/content-journey-discovery';
import { journeyScreensDriver } from './journey-screens-driver';

const EDITION = 'content-published-cc620be7-d4cb-44c0-9da7-7afebdc5395a';

const PLAY = 'game-choice-puzzle-library';

// regression: live-content-discovery-first-page
test('discovery opens Play puzzles, then loads the next page before opening the requested edition', async () => {
  const device = journeyScreensDriver({
    start: 'choices',
    screens: {
      choices: ['game-choices', PLAY],
      'page-1': [
        'content-library',
        'content-play-packs',
        'content-library-browse',
        'content-more-published',
      ],
      loading: ['content-library', 'content-play-packs'],
      'page-2': ['content-library', 'content-play-packs', EDITION],
      edition: ['content-edition'],
    },
    leads: {
      [`choices:${PLAY}`]: 'page-1',
      'page-1:content-more-published': 'loading',
      [`page-2:${EDITION}`]: 'edition',
    },
    arrives: { loading: 'page-2' },
  });
  await discoverJourneyContent(
    { ui: device.ui, timeoutMs: 100 },
    'cc620be7-d4cb-44c0-9da7-7afebdc5395a'
  );
  expect(device.taps).toEqual([PLAY, 'content-more-published', EDITION]);
});
