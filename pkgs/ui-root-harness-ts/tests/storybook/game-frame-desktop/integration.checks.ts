import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

const DESKTOP = { width: 1440, height: 900 };

async function open(page: Page, id: string) {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

async function inFirstView(page: Page, testId: string) {
  const box = await page.getByTestId(testId).first().boundingBox();
  if (box === null) throw new Error(`${testId} is not shown`);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(DESKTOP.height);
}

// regression: game-frame-desktop-own-seat-below-fold
test('storybook integration: game frame keeps the own seat, its actions and a watcher notice in a 1440x900 window', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await open(page, 'screens-game-sessions-stage--stand-in');
  await inFirstView(page, 'game-session-seat-near');
  await inFirstView(page, 'game-session-reclaim');
  await open(page, 'screens-game-sessions-stage--watching');
  await inFirstView(page, 'game-session-watching');
  await open(page, 'screens-game-sessions-stage--your-turn');
  await inFirstView(page, 'game-session-seat-near');
  expect(
    await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)
  ).toBe(0);
});

// regression: game-frame-desktop-board-rail-gap
test('storybook integration: game frame record sits in the side panel beside the board at 1440x900', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await open(page, 'screens-game-sessions-stage--your-turn');
  const board = await page.locator('[data-game-board]').boundingBox();
  const record = await page
    .locator('[data-component="GameSessionReview"]')
    .first()
    .boundingBox();
  if (board === null || record === null) throw new Error('Frame not shown');
  expect(record.x).toBeGreaterThanOrEqual(board.x + board.width);
  expect(record.x + record.width).toBeLessThanOrEqual(DESKTOP.width);
});
