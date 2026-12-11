import { expect, test } from '../../../storybook/browser-test';
import {
  accessibility,
  capture,
  center,
  expectConnectedPairs,
  mousePath,
  openBoard,
} from '../numberlink-board/evidence';

test.use({
  viewport: { width: 390, height: 844 },
  video: { mode: 'retain-on-failure', size: { width: 390, height: 844 } },
  trace: 'retain-on-failure',
});

test(`storybook integration: numberlink-recovery editor selection dark`, async ({
  page,
}, info) => {
  await openBoard(page, 'screens-games-numberlink-editor--five-by-five');
  await capture(page, info, 'first-endpoint-selected');
  await page.getByRole('radio', { name: 'Second endpoint' }).click();
  await capture(page, info, 'second-endpoint-selected');
  await accessibility(page, info);
  await expect(page.getByTestId('numberlink-board-cell-13')).toHaveAttribute(
    'aria-current',
    'true'
  );
});

test(`storybook integration: numberlink-recovery stationary tap dark`, async ({
  page,
}, info) => {
  await openBoard(page);
  await mousePath(page, [0, 1, 2, 3, 8, 13]);
  await capture(page, info, 'connected-before-tap');
  await page.getByTestId('numberlink-board-cell-0').click();
  await capture(page, info, 'after-stationary-tap');
  await expectConnectedPairs(page, 0);
  await expect(
    page.getByTestId('numberlink-board-cell-1')
  ).toHaveAccessibleName('B1: empty');
});

test(`storybook integration: numberlink-recovery leaving the board keeps drawing dark`, async ({
  page,
}, info) => {
  await openBoard(page);
  const start = await center(page, 0);
  const middle = await center(page, 1);
  const board = await page.getByTestId('numberlink-board').boundingBox();
  if (!board) throw new Error('Missing Numberlink board');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(middle.x, middle.y);
  await capture(page, info, 'before-leaving-board');
  await page.mouse.move(middle.x, board.y - 8);
  for (const index of [3, 8, 13]) {
    const point = await center(page, index);
    await page.mouse.move(point.x, point.y);
  }
  await page.mouse.up();
  await capture(page, info, 'after-reentry');
  await expect(
    page.getByTestId('numberlink-board-cell-1')
  ).toHaveAccessibleName('B1: path 1, connected');
  await expectConnectedPairs(page, 1);
});

test(`storybook integration: numberlink-recovery Escape during mouse drawing dark`, async ({
  page,
}, info) => {
  await openBoard(page);
  const start = await center(page, 0);
  const middle = await center(page, 1);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(middle.x, middle.y);
  await capture(page, info, 'before-escape');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await capture(page, info, 'after-escape');
  await expect(
    page.getByTestId('numberlink-board-cell-1')
  ).toHaveAccessibleName('B1: empty');
});
