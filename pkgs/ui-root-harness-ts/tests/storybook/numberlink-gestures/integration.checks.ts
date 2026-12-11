import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  capture,
  center,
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

async function pinchAcrossTrace(page: Page) {
  const session = await page.context().newCDPSession(page);
  const start = await center(page, 0);
  const loose = await center(page, 1);
  const other = await center(page, 7);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number; id: number }[]
  ) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    await touch('touchStart', [{ ...start, id: 1 }]);
    await touch('touchMove', [{ ...loose, id: 1 }]);
    await touch('touchStart', [
      { ...loose, id: 1 },
      { ...other, id: 2 },
    ]);
    for (const delta of [8, 16, 24, 32]) {
      await touch('touchMove', [
        { x: loose.x - delta, y: loose.y, id: 1 },
        { x: other.x + delta, y: other.y, id: 2 },
      ]);
    }
    await touch('touchEnd', []);
  } finally {
    await session.detach();
  }
}

async function trackpadAcrossTrace(page: Page) {
  const start = await center(page, 0);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const next = await center(page, 1);
  await page.mouse.move(next.x, next.y);
  await page.keyboard.down('Control');
  try {
    await page.mouse.wheel(0, -60);
  } finally {
    await page.keyboard.up('Control');
  }
  await page.mouse.up();
  await page.mouse.wheel(100, 8);
}

type Session = {
  page: Page;
  info: TestInfo;
  phone: boolean;
  first: Locator;
  fitWidth: number;
};

async function inspectBoard({ page, info, phone, first, fitWidth }: Session) {
  await capture(page, info, 'fit');
  if (phone) await pinchAcrossTrace(page);
  else await trackpadAcrossTrace(page);
  await capture(page, info, 'inspection');
  const enlarged = await first.boundingBox();
  expect(enlarged?.width).toBeGreaterThan(fitWidth * 1.1);
  await expect(
    page.getByTestId('numberlink-board').locator('[data-path]')
  ).toHaveCount(0);
}

async function drawMagnified({ page, info, phone, first, fitWidth }: Session) {
  await (phone ? touchPath : mousePath)(page, [13, 12]);
  await expect(
    page.getByTestId('numberlink-board-cell-12')
  ).toHaveAccessibleName('C3: path 1, unfinished');
  await capture(page, info, 'magnified-drawing');
  await page.keyboard.press('Delete');
  await page.keyboard.press('0');
  await expect
    .poll(async () => (await first.boundingBox())?.width)
    .toBe(fitWidth);
}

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
  test.describe(`Numberlink board inspection at ${width}`, () => {
    test.use({
      viewport: { width, height: width === 390 ? 844 : 1024 },
    });
    test('storybook integration: numberlink-gestures inspect, fit and draw', async ({
      page,
    }, info) => {
      await openBoard(page);
      const first = page.getByTestId('numberlink-board-cell-0');
      const fit = await first.boundingBox();
      if (!fit) throw new Error('Missing first endpoint');
      const session: Session = {
        page,
        info,
        phone: width === 390,
        first,
        fitWidth: fit.width,
      };
      await inspectBoard(session);
      await drawMagnified(session);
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
