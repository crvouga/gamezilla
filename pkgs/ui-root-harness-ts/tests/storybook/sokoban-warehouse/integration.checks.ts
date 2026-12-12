import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { openSokoban } from '../sokoban-overhaul/evidence';
import { inspectWarehouse } from './inspect-warehouse';

const viewport = { width: 390, height: 844 };
test.use({
  viewport,
  hasTouch: true,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

// regression: sokoban-motion-global-in-view-mode
test('storybook integration: Sokoban cancelled touch, swipe and undo', async ({
  page,
}, info) => {
  await inspectWarehouse(page, info, 'touch');
});

test('storybook integration: co-op workshop ignores interrupted touches and paints once per tap', async ({
  page,
}) => {
  await openSokoban(page, 'relay--together');
  await page.getByRole('button', { name: 'Take robot 1' }).tap();
  await page.getByText(/Choose a shift/).tap();
  await page.getByText('Build from this shift').tap();
  const draft = page.getByTestId('relay-draft');
  await interruptDraftTouches(page);
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeDisabled();
  const cell = page.getByTestId('relay-cell-8');
  await cell.tap();
  await expect(page.getByText('Place both robots.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo edit' }).tap();
  await expect(
    page.getByRole('button', { name: 'Save and play' })
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Save and play' }).tap();
  await expect(page.getByText('Custom shift')).toBeVisible();
  await expect(draft).toHaveCount(0);
  await page.getByRole('button', { name: 'C2 Floor' }).tap();
  await page.getByRole('button', { name: 'D2 Floor Crate' }).tap();
  await expect(page.getByText(/2 moves/)).toBeVisible();
  await page.getByRole('button', { name: 'Restart', exact: true }).tap();
  await expect(page.getByText(/0 moves/)).toBeVisible();
  await page.getByRole('button', { name: 'Leave seat' }).tap();
  await expect(
    page.getByRole('button', { name: 'Take robot 1' })
  ).toBeVisible();
  await expect(page.getByText(/Choose a shift/)).toHaveCount(0);
});

test('storybook integration: read-only co-op cannot claim robots or edit the live board', async ({
  page,
}) => {
  await openSokoban(page, 'relay--together&args=disabled:true');
  await expect(page.getByText('Watching the shift')).toBeVisible();
  const board = page.getByTestId('relay-board');
  await expect(board).toHaveAttribute('aria-disabled', 'true');
  await board.tap({ force: true });
  await page.keyboard.press('ArrowRight');
  await expect(board.getByRole('button')).toHaveCount(0);
  await expect(page.getByText(/Choose a shift/)).toHaveCount(0);
  await expect(page.getByText(/0 moves/)).toBeVisible();
});

async function interruptDraftTouches(page: Page) {
  const draft = page.getByTestId('relay-draft');
  const box = await draft.boundingBox();
  if (!box) throw new Error('Missing draft');
  const touch = await page.context().newCDPSession(page);
  const finger = (id: number, x: number) => ({
    id,
    x: box.x + x * box.width,
    y: box.y + box.height * 0.4,
  });
  try {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [finger(1, 0.4), finger(2, 0.6)],
    });

    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [finger(1, 0.35)],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [finger(1, 0.7)],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: [],
    });
  } finally {
    await touch.detach();
  }
}
