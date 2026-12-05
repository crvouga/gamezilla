import type { Page } from '@playwright/test';
import { visualScenarios } from '../../storybook/scenarios';
import { readStoryIndex } from './story-index';
import { verifyStoryScenario } from './verify-story-scenario';

export const storyIndex = readStoryIndex(
  new URL('../../.cache/storybook/index.json', import.meta.url)
);

export async function verifyBoardRegression(
  page: Page,
  id: string,
  width: number
) {
  const story = storyIndex.entries[id];
  if (!story) throw new Error(`Missing regression story: ${id}`);
  const scenario = visualScenarios(story).find((item) => item.width === width);
  if (!scenario) throw new Error(`Missing regression viewport: ${width}`);
  await verifyStoryScenario(page, id, scenario);
}
