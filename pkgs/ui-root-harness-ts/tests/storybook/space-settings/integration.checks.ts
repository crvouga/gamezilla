import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { visualScenarios } from '../../../storybook/scenarios';
import { verifyStoryScenario } from '../verify-story-scenario';

const STORY_ID = 'screens-space-manage-people--settings';

type Entry = { id: string; type: string; importPath: string };
const index = JSON.parse(
  readFileSync(
    new URL('../../../.cache/storybook/index.json', import.meta.url),
    'utf8'
  )
) as { entries: Record<string, Entry> };

// regression: space-settings-modal-height
test('storybook integration: Space settings keeps its frame height across tabs', async ({
  page,
}) => {
  const story = index.entries[STORY_ID];
  if (!story) throw new Error(`Missing story: ${STORY_ID}`);
  const scenario = visualScenarios(story).find((item) => item.width === 390);
  if (!scenario) throw new Error('Missing Space settings 390px scenario');
  // The story's play function switches General, People, Sharing and back and
  // asserts the modal frame keeps one height; a failed play fails this check.
  await verifyStoryScenario(page, STORY_ID, scenario);
});
