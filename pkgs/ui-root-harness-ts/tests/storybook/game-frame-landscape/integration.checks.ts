import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

test.use({ trace: 'retain-on-failure', hasTouch: true });

async function openStory(page: Page, id: string) {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

async function box(page: Page, selector: string, index = 0) {
  const rect = await page.locator(selector).nth(index).boundingBox();
  if (!rect) throw new Error(`Missing ${selector}`);
  return rect;
}

async function checkLandscapeFrame(page: Page) {
  await page.setViewportSize({ width: 844, height: 390 });
  await openStory(page, 'screens-games-chess-board--your-turn');
  const board = await box(page, '[data-game-board]');
  for (const seat of await page
    .locator('[data-component="GamePlayerChip"]')
    .all()) {
    await expect(seat).toBeInViewport({ ratio: 1 });
    const bounds = await seat.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(board.x + board.width);
  }
  const actions = await box(page, '[data-testid="space-flip-board"]');
  expect(actions.x).toBeGreaterThanOrEqual(board.x + board.width);
  expect(actions.y + actions.height).toBeLessThanOrEqual(390);
  for (const square of ['a1', 'h8']) {
    const cell = page.locator(`[data-square="${square}"]`);
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeInViewport({ ratio: 1 });
    expect(
      (await box(page, `[data-square="${square}"]`)).width
    ).toBeGreaterThanOrEqual(32);
    expect(await box(page, '[data-testid="space-flip-board"]')).toEqual(
      actions
    );
  }
}

// regression: game-frame-board-below-short-landscape-fold
test('storybook integration: chess game frame 844x390 keeps board, seats and actions in view', async ({
  page,
}) => {
  await checkLandscapeFrame(page);
});

for (const width of [320, 1440]) {
  test(`storybook integration: names and game actions at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const story of [
      'screens-games-chess-board--your-turn',
      'screens-games-chess-board--spectator-view',
      'screens-matchmaking-stage--long-name',
    ]) {
      await openStory(page, story);
      const names = page.locator('[data-component="GamePlayerChip"] [title]');
      await expect(names.first()).toBeVisible();
      for (const name of await names.all()) {
        expect(
          await name.evaluate((node) => node.scrollWidth <= node.clientWidth)
        ).toBe(true);
      }
      const actions = page.locator(
        '[data-component="GameCommandBar"] button:visible, [data-testid="space-flip-board"]:visible'
      );
      await expect(actions.first()).toBeVisible();
      const board = await box(page, '[data-game-board]');
      for (const action of await actions.all()) {
        await expect(action).toBeInViewport({ ratio: 1 });
        const bounds = await action.boundingBox();
        if (!bounds) throw new Error('Missing game action');
        expect(
          bounds.y >= board.y + board.height - 1 ||
            bounds.y + bounds.height <= board.y + 1 ||
            bounds.x >= board.x + board.width - 1 ||
            bounds.x + bounds.width <= board.x + 1
        ).toBe(true);
      }
    }
  });
}
