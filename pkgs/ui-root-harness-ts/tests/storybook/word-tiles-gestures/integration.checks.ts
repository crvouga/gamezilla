import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  markEvidencePhase,
  observeInput,
  openStory,
  recordEvidence,
} from '../word-tiles/evidence';
import { retainEvidence } from '../word-tiles/retained-evidence';

import {
  assertPlacement,
  centerCell,
  point,
  rackTile,
  viewport,
} from './board-targets';
import { measureGestures, saveGestures } from './gesture-evidence';

test.use({ video: 'retain-on-failure', trace: 'retain-on-failure' });
test.beforeEach(async ({ page }) => observeInput(page));
test.afterEach(async ({ page }, info) => recordEvidence(page, info));

test.describe('desktop', () => {
  test.use({
    viewport: { width: 1440, height: 900 },
    contextOptions: { reducedMotion: 'no-preference' },
  });
  test('storybook integration: word-tiles gesture desktop cancel, move and return', async ({
    page,
  }, info) => {
    await openStory(page, 'four-player-match');
    await measureGestures(page);
    await retainEvidence(info, 'opening-board.png', {
      body: await viewport(page).screenshot(),
      contentType: 'image/png',
    });
    await dragCancelAndDrop(page, info);
    await assertPlacement(page);
    await saveGestures(page, info);
    const neighbor = page.getByTestId('game-session-board-cell-g8');
    await centerCell(page).dragTo(neighbor);
    await expect(neighbor).toHaveAttribute('data-state', 'tentative');
    await expect(centerCell(page)).toHaveAttribute('data-state', 'empty');
    await neighbor.dragTo(rackTile(page));
    await expect(neighbor).toHaveAttribute('data-state', 'empty');
    await expect(rackTile(page)).not.toHaveAttribute('data-placed', 'true');
  });
});

async function dragCancelAndDrop(page: Page, info: TestInfo): Promise<void> {
  const src = await point(rackTile(page));
  const dest = await point(centerCell(page));
  await markEvidencePhase(page, 'gesture-drag');
  for (const cancel of [true, false]) {
    await page.mouse.move(src.x, src.y);
    await page.mouse.down();
    await page.mouse.move(dest.x, dest.y, { steps: 12 });
    await expect(centerCell(page)).toHaveAttribute('data-drop-target', 'true');
    await retainEvidence(
      info,
      cancel ? 'cancel-target.png' : 'drop-target.png',
      {
        body: await viewport(page).screenshot(),
        contentType: 'image/png',
      }
    );
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
    if (cancel)
      await expect(centerCell(page)).toHaveAttribute('data-state', 'empty');
  }
}

test('storybook integration: word-tiles gesture assigned blank remains marked after commit', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openStory(page, 'three-player-match');
  const board = page.getByTestId('game-session-board');
  const blank = centerCell(page);
  for (const [tile, square] of [
    ['11', 'g8'],
    ['98', 'h8'],
    ['82', 'i8'],
  ]) {
    await page.getByTestId(`game-session-board-rack-${tile}`).click();
    await page.getByTestId(`game-session-board-cell-${square}`).click();
    if (tile === '98')
      await page.getByTestId('game-session-board-blank-A').click();
  }
  await expect(blank).toHaveAttribute('data-state', 'tentative');
  await expect(blank.getByText('A', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'underline'
  );
  await page.getByTestId('game-session-board-submit').click();
  await expect(blank).toHaveAttribute('data-state', 'recent');
  await expect(blank).toHaveAccessibleName(
    'A 0, h8, blank played as A, last move'
  );
  await expect(blank).toHaveCSS('animation-name', /word-tile-placed/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(blank).toHaveCSS('animation-name', 'none');
  await expect(blank.getByText('A', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'underline'
  );
  await expect(board.getByText('C', { exact: true })).toHaveCSS(
    'text-decoration-line',
    'none'
  );
  await retainEvidence(info, 'committed-blank.png', {
    body: await viewport(page).screenshot(),
    contentType: 'image/png',
  });
});
