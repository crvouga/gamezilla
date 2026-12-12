import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  capture,
  mousePath,
  openBoard,
  touchPath,
} from '../numberlink-board/evidence';

test.use({
  hasTouch: true,
  contextOptions: { reducedMotion: 'no-preference' },
  video: { mode: 'retain-on-failure', size: { width: 1440, height: 1024 } },
  trace: 'retain-on-failure',
});

async function pickUpAndCorrect(page: Page, info: TestInfo, first: Locator) {
  await first.focus();
  await page.keyboard.press('Enter');
  const terminal = first.locator('[data-shape]');
  await expect(terminal).toHaveAttribute('data-tracing', 'true');
  await expect
    .poll(() =>
      terminal.evaluate((node) =>
        getComputedStyle(node)
          .transitionDuration.split(',')
          .some((value) => parseFloat(value) > 0)
      )
    )
    .toBe(true);
  await capture(page, info, 'pickup');
  await page.keyboard.press('Escape');
  await mousePath(page, [0, 1, 2, 1]);
  const tip = page.getByTestId('numberlink-board').locator('circle');
  await expect(tip).toHaveCount(1);
  await capture(page, info, 'corrected');
  await mousePath(page, [0, 1, 2, 3, 8, 13]);
  await expect(tip).toHaveCount(0);
  await expect(
    page.getByTestId('numberlink-board-cell-13')
  ).toHaveAccessibleName('D3: endpoint 1, connected');
  await expect(first.locator('[data-shape]')).toHaveCSS(
    'animation-name',
    /join-path/
  );
  await capture(page, info, 'joined');
}

async function expectReducedMotion(first: Locator) {
  await expect(first.locator('[data-shape]')).toHaveCSS(
    'animation-name',
    'none'
  );
  await expect(first.locator('[data-shape]')).toHaveCSS(
    'transition-duration',
    '0s'
  );
}

for (const width of [390, 1440]) {
  test.describe(`Numberlink tracing at ${width}`, () => {
    test.use({
      viewport: { width, height: width === 390 ? 844 : 1024 },
    });
    test('storybook integration: numberlink-gestures trace and clear', async ({
      page,
    }, info) => {
      await openBoard(page);
      const first = page.getByTestId('numberlink-board-cell-0');
      await (width === 390 ? touchPath : mousePath)(page, [0, 1, 2, 3, 8, 13]);
      await expect(first).toHaveAttribute('data-connected', 'true');
      if (width === 390) await first.tap();
      else await first.click();
      await expect(
        page.getByTestId('numberlink-board').locator('[data-path]')
      ).toHaveCount(0);
      await pickUpAndCorrect(page, info, first);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expectReducedMotion(first);
    });
  });
}

test('storybook integration: numberlink-gestures matching labels and stitches at the same hue', async ({
  page,
}, info) => {
  await openBoard(
    page,
    'screens-games-numberlink-puzzle--dense-board-half-drawn'
  );
  const board = page.getByTestId('numberlink-board');
  for (const row of [0, 1]) {
    for (const col of [0, 19]) {
      const end = page.getByTestId(`numberlink-board-cell-${row * 20 + col}`);
      await expect(end).toHaveAttribute('data-tone', 'blue');
      await expect(end).toHaveText(String(row + 1));
    }
  }
  const stitches = await board
    .locator('g[data-stitch] path')
    .evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).strokeDasharray)
    );
  expect(new Set(stitches).size).toBeGreaterThan(1);
  await capture(page, info, 'same-hue');
});
