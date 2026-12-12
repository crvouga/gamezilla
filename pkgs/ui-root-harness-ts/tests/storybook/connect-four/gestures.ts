import { writeFile } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { openBoard } from './capture';

type Point = { x: number; y: number };
const board = (page: Page) => page.getByTestId('game-session-board');
const column = (page: Page, n: number) =>
  page.getByTestId(`game-session-board-column-${n}`);
async function center(page: Page, n: number) {
  const box = await column(page, n).boundingBox();
  if (!box) throw Error('Missing column');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
async function capture(page: Page, info: TestInfo, name: string) {
  const rack = board(page);
  await rack.screenshot({ path: info.outputPath(name + '.png') });
  await writeFile(
    info.outputPath(name + '-box.json'),
    JSON.stringify(await rack.boundingBox())
  );
}
async function input(page: Page, touch: boolean) {
  const cdp = await page.context().newCDPSession(page);
  function fingers(
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    points: Point[]
  ) {
    return cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, i) => ({ ...p, id: i + 1 })),
    });
  }
  return {
    async start(p: Point) {
      if (touch) await fingers('touchStart', [p]);
      else {
        await page.mouse.move(p.x, p.y);
        await page.mouse.down();
      }
    },
    async move(p: Point) {
      if (touch) await fingers('touchMove', [p]);
      else await page.mouse.move(p.x, p.y, { steps: 5 });
    },
    async release() {
      if (touch) await fingers('touchEnd', []);
      else await page.mouse.up();
    },
    fingers,
  };
}
async function slide(page: Page, info: TestInfo, touch: boolean) {
  const driver = await input(page, touch);
  const before = await board(page).getAttribute('data-cells');
  const played = board(page).locator('[data-cell]:not([data-disc="0"])');
  const count = await played.count();
  await driver.start(await center(page, 2));
  await expect(board(page)).toHaveAttribute('data-preview-cell', '1');
  await driver.move(await center(page, 4));
  await expect(board(page)).toHaveAttribute('data-preview-cell', '17');
  await expect(board(page)).toHaveAttribute('data-cells', before ?? '');
  await capture(page, info, 'aim');
  await driver.release();
  await expect(page.getByTestId('game-session-board-cell-17')).toHaveAttribute(
    'data-disc',
    '1'
  );
  await expect(played).toHaveCount(count + 1);
  await capture(page, info, 'placed');
}
async function cancelAim(page: Page, touch: boolean) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBoard(page, 'drop-a-disc', 'system');
  const driver = await input(page, touch);
  const before = await board(page).getAttribute('data-cells');
  await driver.start(await center(page, 2));
  if (touch) await driver.fingers('touchCancel', []);
  else {
    await page.keyboard.press('Escape');
    await driver.release();
  }
  await expect(board(page)).toHaveAttribute('data-cells', before ?? '');
  await column(page, 2).focus();
  await page.keyboard.press('Enter');
  const cell = page.getByTestId('game-session-board-cell-1');
  await expect(cell).toHaveAttribute('data-disc', '1');
  await expect(cell.locator('span')).toHaveCSS('animation-name', 'none');
}
async function switchToKeyboard(page: Page, touch: boolean) {
  await openBoard(page, 'drop-a-disc', 'system');
  const rack = board(page);
  const before = await rack.getAttribute('data-cells');
  const driver = await input(page, touch);
  await column(page, 2).focus();
  await driver.start(await center(page, 2));
  await driver.move(await center(page, 4));
  await expect(rack).toHaveAttribute('data-preview-cell', '17');
  await page.keyboard.press('Home');
  await expect(column(page, 1)).toBeFocused();
  await driver.release();
  await expect(rack).toHaveAttribute('data-cells', before ?? '');
  await expect(rack).toHaveAttribute('data-preview-cell', '0');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('game-session-board-cell-0')).toHaveAttribute(
    'data-disc',
    '1'
  );
}

async function cancelSwipe(page: Page, touch: boolean) {
  await openBoard(page, 'drop-a-disc', 'system');
  const rack = board(page);
  const before = await rack.getAttribute('data-cells');
  const driver = await input(page, touch);
  const start = await center(page, 3);
  await driver.start(start);
  await driver.move({ ...start, y: start.y + 42 });
  await driver.release();
  await expect(rack).toHaveAttribute('data-cells', before ?? '');
  if (!touch) return;
  await expect(column(page, 3)).toHaveCSS('touch-action', 'pan-y pinch-zoom');
  await driver.start(start);
  await driver.fingers('touchStart', [start, await center(page, 5)]);
  await driver.release();
  await expect(rack).toHaveAttribute('data-cells', before ?? '');
  await column(page, 2).tap();
  await expect(rack).not.toHaveAttribute('data-cells', before ?? '');
}

export function defineGestures(width: number) {
  test.describe(`Connect Four rack ${width}`, () => {
    test('storybook integration: connect-four keyboard takes over a pending slide', async ({
      page,
    }) => switchToKeyboard(page, width === 390));
    test('storybook integration: connect-four vertical swipe and multi-touch cancellation', async ({
      page,
    }) => cancelSwipe(page, width === 390));
    test('storybook integration: connect-four canceled aim and keyboard recovery', async ({
      page,
    }) => cancelAim(page, width === 390));
    test('storybook integration: connect-four slide and release one disc', async ({
      page,
    }, info) => {
      await openBoard(page, 'drop-a-disc', 'system');
      await slide(page, info, width === 390);
    });
  });
}
