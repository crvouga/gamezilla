import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import { runStoryAxe } from '../story-axe';

export async function openSokoban(
  page: Page,
  story: string,
  motion?: 'system'
) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.addInitScript(() => {
    Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
  });
  await page.goto(
    `/iframe.html?id=screens-games-sokoban-${story}&viewMode=story${motion ? '&globals=motion:system' : ''}`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await expect(page.locator('.sb-errordisplay')).not.toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expectBoardsDrawn(page);
}

const MINIMUM_DRAWN_BOARD = 120;

export async function expectBoardsDrawn(page: Page) {
  const boards = await page.getByTestId('sokoban-board').all();
  for (const board of boards) {
    await expect
      .poll(async () => {
        const box = await board.boundingBox();
        return Math.min(box?.width ?? 0, box?.height ?? 0);
      })
      .toBeGreaterThanOrEqual(MINIMUM_DRAWN_BOARD);
  }
}

export async function capture(page: Page, info: TestInfo, state: string) {
  const path = info.outputPath(`${state}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await info.attach(state, { path, contentType: 'image/png' });
}

export async function accessibility(
  page: Page,
  info: TestInfo,
  state = 'fresh'
) {
  const result = await runStoryAxe(page);
  await info.attach(`accessibility-${state}.json`, {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  process.stdout.write(
    `SOKOBAN_AXE ${JSON.stringify({
      test: info.title,
      state,
      violations: result.violations.map((item) => [item.id, item.nodes.length]),
      incomplete: result.incomplete.map((item) => [item.id, item.nodes.length]),
      passes: result.passes.length,
    })}\n`
  );
  expect(
    result.violations.filter(
      (item) => item.impact === 'serious' || item.impact === 'critical'
    )
  ).toEqual([]);
}

export async function counts(page: Page, moves: number, pushes?: number) {
  const status = page.getByTestId('sokoban-counts');
  await expect(status).toHaveAttribute('data-moves', String(moves));
  if (pushes !== undefined)
    await expect(status).toHaveAttribute('data-pushes', String(pushes));
}
