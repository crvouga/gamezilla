import { readFileSync } from 'node:fs';
import { test } from '../../../storybook/browser-test';
import { visualScenarios } from '../../../storybook/scenarios';
import { parseStoryIndex } from '../story-index-entries';
import { verifyStoryScenario } from '../verify-story-scenario';

const STORY_ID = 'screens-spaces-members--settings';

const index = parseStoryIndex(
  JSON.parse(
    readFileSync(
      new URL('../../../.cache/storybook/index.json', import.meta.url),
      'utf8'
    )
  )
);

// regression: space-settings-modal-height
test('storybook integration: Space settings keeps its frame height across tabs', async ({
  page,
}) => {
  const story = index.entries[STORY_ID];
  if (!story) throw new Error(`Missing story: ${STORY_ID}`);
  const scenario = visualScenarios(story).find((item) => item.width === 390);
  if (!scenario) throw new Error('Missing Space settings 390px scenario');
  await verifyStoryScenario(page, STORY_ID, scenario);
});
