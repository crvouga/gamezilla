import { test } from '../../storybook/browser-test';
import { verifyStoryScenario } from './verify-story-scenario';

// regression: builder-stories-reference-retired-hub
test('storybook integration: builder-board--puzzle and builder-details--done use the current authoring screens', async ({
  page,
}) => {
  for (const width of [390, 1440]) {
    for (const story of [
      'screens-puzzle-packs-builder-board--puzzle',
      'screens-puzzle-packs-builder-details--done',
    ]) {
      await verifyStoryScenario(page, story, {
        width,
        height: 844,
        globals: {},
        suffix: '',
      });
    }
  }
});
