import type { Page } from '@playwright/test';
import { test } from '../../storybook/browser-test';
import { visualScenarios } from '../../storybook/scenarios';
import { readStoryIndex } from './story-index';
import { verifyStoryScenario } from './verify-story-scenario';

const index = readStoryIndex(
  new URL('../../.cache/storybook/index.json', import.meta.url)
);
async function verify(page: Page, id: string, width: number) {
  const story = index.entries[id];
  if (!story) throw new Error(`Missing story: ${id}`);
  const scenario = visualScenarios(story).find((item) => item.width === width);
  if (!scenario) throw new Error(`Missing viewport: ${width}`);
  await verifyStoryScenario(page, id, scenario);
}

// regression: quoridor-goal-marker-reset-border
test('screens-games-quoridor-classic--opening regression quoridor-goal-marker-reset-border', async ({
  page,
}) => {
  await verify(page, 'screens-games-quoridor-classic--opening', 390);
});

// regression: word-tiles-fitted-cell-rounded-hit-gap
test('screens-games-word-tiles-puzzle--reach-target regression word-tiles-fitted-cell-rounded-hit-gap', async ({
  page,
}) => {
  await verify(page, 'screens-games-word-tiles-puzzle--reach-target', 1440);
});

// regression: word-tiles-desktop-seat-host-clipping
test('screens-games-word-tiles-board--assign-a-blank regression word-tiles-desktop-seat-host-clipping', async ({
  page,
}) => {
  await verify(page, 'screens-games-word-tiles-board--assign-a-blank', 1440);
});

// regression: shared-frame-draw-board-below-bound
test('screens-game-sessions-stage-board-priority--drawn regression shared-frame-draw-board-below-bound', async ({
  page,
}) => {
  await verify(page, 'screens-game-sessions-stage-board-priority--drawn', 390);
});

// regression: game-result-command-bar-shifts-board
test('screens-game-sessions-stage-board-priority--win keeps the same board geometry through dismissal and reopening', async ({
  page,
}) => {
  await verify(page, 'screens-game-sessions-stage-board-priority--win', 390);
});

// regression: word-tiles-enlarged-tools-misaligned
test('screens-games-word-tiles-board--enlarged-coordinates keeps phone tools inside the precision board edges', async ({
  page,
}) => {
  await verify(
    page,
    'screens-games-word-tiles-board--enlarged-coordinates',
    390
  );
});

// regression: storybook-menu-host-clips
test('components-overlays-contextmenu--page gives every menu item room in the surface host', async ({
  page,
}) => {
  await verify(page, 'components-overlays-contextmenu--page', 390);
});
