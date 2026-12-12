import { expect, test } from '../../../storybook/browser-test';
import {
  accessibility,
  capture,
  counts,
  openSokoban,
} from '../sokoban-overhaul/evidence';

const viewport = { width: 390, height: 844 };
test.use({
  hasTouch: true,
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test('storybook integration: Sokoban editor corrects a missing worker', async ({
  page,
}, info) => {
  await openSokoban(page, 'editor--edit-and-correct');
  await expect(page.getByTestId('sokoban-ready')).toBeVisible();
  await expect(page.getByTestId('sokoban-square-B3')).toHaveAttribute(
    'data-identity',
    'three'
  );
  await capture(page, info, 'editor-corrected');
  await accessibility(page, info);
});

test('storybook integration: Sokoban touch swipe and cancellation preserve one-step steering', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--fresh');
  const box = await page.getByTestId('sokoban-board').boundingBox();
  if (!box) throw new Error('Sokoban board is missing');
  const touch = await page.context().newCDPSession(page);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  try {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...point, x: point.x + 60 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await counts(page, 1, 1);
    await capture(page, info, 'touch-push');
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: [],
    });
    await counts(page, 1, 1);
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...point, x: point.x - 60 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await counts(page, 2, 1);
    await capture(page, info, 'after-touch-cancel');
  } finally {
    await touch.detach();
  }
});

test('storybook integration: Sokoban mouse taps and captured outside release', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--fresh');
  const board = page.getByTestId('sokoban-board');
  await board.getByRole('button', { name: /Push C4/ }).click();
  await counts(page, 1, 1);
  const box = await board.boundingBox();
  if (!box) throw new Error('Sokoban board is missing');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 48, box.y + box.height / 2);
  await page.mouse.up();
  await counts(page, 2, 2);
  await capture(page, info, 'mouse-push');
  await page.mouse.move(box.x + 48, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(0, box.y + box.height / 2);
  await page.mouse.up();
  await counts(page, 3, 2);
  await capture(page, info, 'outside-release');
});

test('storybook integration: Sokoban static preview preserves native touch scrolling and tab order', async ({
  page,
}, info) => {
  await openSokoban(page, 'preview--default');
  const board = page.locator('[data-component="TileBoard"]');
  await expect(board).toHaveAttribute('tabindex', '-1');
  await expect(board).toHaveAttribute('data-interactive', 'false');
  await expect(board).toHaveCSS('touch-action', 'auto');
  await page.keyboard.press('Tab');
  await expect(board).not.toBeFocused();
  await capture(page, info, 'static-preview');
});

test('storybook integration: Sokoban queued input limit is explicit', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--disabled');
  const board = page.getByTestId('sokoban-board');
  for (const key of [
    'ArrowRight',
    'ArrowRight',
    'ArrowLeft',
    'ArrowLeft',
    'ArrowRight',
  ])
    await board.press(key);
  await counts(page, 0, 0);
  await expect(page.getByTestId('sokoban-saving')).toHaveText(
    'Not added: four moves waiting.'
  );
  await capture(page, info, 'queue-full');
});

test('storybook integration: robot focus, floor routes and direct pushes use touch without a pad', async ({
  page,
}) => {
  await openSokoban(page, 'puzzle--fresh');
  const board = page.getByTestId('sokoban-board');
  const worker = board.locator('[data-target="actor"]');
  await expect(page.getByTestId('sokoban-move')).toHaveCount(0);
  await worker.tap();
  await expect(board).toHaveAttribute('data-magnified', 'true');
  await worker.tap();
  await expect(board).toHaveAttribute('data-magnified', 'false');
  await counts(page, 0, 0);
  const crate = board.getByRole('button', { name: /Push [CD]4/ });
  expect((await crate.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  await crate.tap();
  await counts(page, 1, 1);
  await crate.tap();
  await counts(page, 2, 2);
  await page.getByRole('button', { name: 'Restart', exact: true }).tap();
  await board.getByRole('img', { name: 'E5: floor' }).tap();
  await counts(page, 4, 0);
});

test('storybook integration: co-op robot seats and shared undo live on the same board', async ({
  page,
}) => {
  await openSokoban(page, 'relay--together');
  const board = page.getByTestId('relay-board');
  await board.getByRole('button', { name: 'Take robot 1' }).tap();
  await board.getByRole('button', { name: 'C2 Floor' }).tap();
  await board.getByRole('button', { name: 'D2 Floor Crate' }).tap();
  await board.getByRole('button', { name: 'Take robot 2' }).tap();
  await expect(page.getByText('You · Robot 2')).toBeVisible();
  await expect(page.getByText(/2 moves/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(page.getByText(/1 moves/)).toBeVisible();
});
