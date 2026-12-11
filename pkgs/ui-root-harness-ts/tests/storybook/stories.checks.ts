import { expect, test } from '../../storybook/browser-test';
import { visualScenarios } from '../../storybook/scenarios';
import {
  storyIndex as index,
  verifyBoardRegression,
} from './board-regression-verifier';
import './board-regressions-follow-up.checks.ts';
import './board-regressions-games.checks.ts';
import './board-regressions-layout-fixes.checks.ts';
import { verifyStoryScenario } from './verify-story-scenario';

const pinnedExamples = new Set([
  'primitives-sparkline--states dark',
  'product-cardtable--states dark',
  'product-bug-report--describe-and-send dark',
  'screens-matchmaking-result--open-moves dark',
  'screens-puzzles-result--unrated dark',
  'screens-puzzles-import--open-source dark-1440',
]);
for (const story of Object.values(index.entries).filter(
  (e) => e.type === 'story'
)) {
  for (const scenario of visualScenarios(story)) {
    const { suffix } = scenario;
    if (pinnedExamples.has(`${story.id} dark${suffix}`)) continue;
    test(`${story.id} dark${suffix}`, async ({ page }) => {
      await verifyStoryScenario(page, story.id, scenario);
    });
  }
}

// regression: storybook-ubuntu-renderer-baselines
test('primitives-sparkline--states dark', async ({ page }) => {
  const story = index.entries['primitives-sparkline--states'];
  if (!story) throw new Error('Missing Sparkline states story');
  const scenario = visualScenarios(story).find(
    (candidate) => candidate.width === 390
  );
  if (!scenario) throw new Error('Missing Sparkline dark 390px scenario');
  await verifyStoryScenario(page, 'primitives-sparkline--states', scenario);
});

// regression: desktop-puzzle-import-story-loses-screen
test('screens-puzzles-import--open-source dark-1440', async ({ page }) => {
  await verifyBoardRegression(
    page,
    'screens-puzzles-import--open-source',
    1440
  );
  await expect(page.getByTestId('puzzle-source-saved')).toBeVisible();
  await expect(page.locator('[data-component="AppBar"]')).toHaveCount(0);
});

// regression: matchmaking-result-story-closed-record
test('screens-matchmaking-result--open-moves dark', async ({ page }, info) => {
  await verifyBoardRegression(
    page,
    'screens-matchmaking-result--open-moves',
    390
  );
  await page.getByRole('button', { name: 'Game record', exact: true }).click();
  const record = page.getByRole('dialog', { name: 'Game record', exact: true });
  await expect(
    record.getByTestId('multiplayer-copy-final-position')
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath('finished-game-record.png') });
});

test('storybook integration: product-bug-report--describe-and-send dark', async ({
  page,
}, info) => {
  await verifyBoardRegression(
    page,
    'product-bug-report--describe-and-send',
    390
  );
  await expect(
    page.getByRole('textbox', { name: 'Your feedback' })
  ).toHaveValue('It froze');
  await page.screenshot({
    path: info.outputPath('feedback-draft.png'),
    fullPage: true,
  });
});

// regression: puzzle-result-details-inaccessible-by-keyboard
test('storybook integration: screens-puzzles-result--unrated dark', async ({
  page,
}) => {
  await verifyBoardRegression(page, 'screens-puzzles-result--unrated', 390);
});
