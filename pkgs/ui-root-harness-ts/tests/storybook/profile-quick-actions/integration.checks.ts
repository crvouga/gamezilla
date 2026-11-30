import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { visualScenarios } from '../../../storybook/scenarios';
import { verifyStoryScenario } from '../verify-story-scenario';

const STORY_ID = 'screens-profile-tab--quick-actions';

type Entry = { id: string; type: string; importPath: string };
const index = JSON.parse(
  readFileSync(
    new URL('../../../.cache/storybook/index.json', import.meta.url),
    'utf8'
  )
) as { entries: Record<string, Entry> };

// regression: profile-quick-actions-space-navigation
test('storybook integration: Profile quick actions act on the profile owner, not space navigation', async ({
  page,
}) => {
  const story = index.entries[STORY_ID];
  if (!story) throw new Error(`Missing story: ${STORY_ID}`);
  const scenario = visualScenarios(story).find((item) => item.width === 390);
  if (!scenario)
    throw new Error('Missing Profile quick actions 390px scenario');
  // The story's play function asserts there is no 'Browse spaces' quick action
  // and that Change avatar acts on the profile; a failed play fails this check.
  await verifyStoryScenario(page, STORY_ID, scenario);
});
