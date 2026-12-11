import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

test.use({ video: 'retain-on-failure', trace: 'retain-on-failure' });

async function boardGeometry(page: Page, story: string) {
  await page.goto(
    `/iframe.html?id=screens-games-battleship-board--${story}&viewMode=story`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await expect(page.getByTestId('game-session-record')).toBeVisible();
  return page.evaluate(() => {
    const box = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null;
    const board = box('[data-testid="game-session-board"]');
    const record = box('[data-testid="game-session-record"]');
    return {
      boardTop: (board?.top ?? Number.NaN) + window.scrollY,
      recordHeight: record?.height ?? Number.NaN,
      recordBeforeBoard:
        board !== null && record !== null && record.bottom <= board.top,
    };
  });
}

test('storybook integration: the phone board stays where it is from no moves to the first moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const empty = await boardGeometry(page, 'opening');
  await expect(page.getByTestId('game-session-record')).toContainText(
    'No moves yet.'
  );
  const played = await boardGeometry(page, 'your-turn');
  await expect(page.getByTestId('game-session-record')).not.toContainText(
    'No moves yet.'
  );
  expect([empty.recordBeforeBoard, played.recordBeforeBoard]).toEqual([
    true,
    true,
  ]);
  expect(
    Math.abs(played.recordHeight - empty.recordHeight)
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(played.boardTop - empty.boardTop)).toBeLessThanOrEqual(1);
});
