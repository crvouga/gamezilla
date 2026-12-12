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
test('storybook integration: Sokoban touch board inspection, push and undo', async ({
  page,
}, info) => {
  await inspectWarehouse(page, info, 'touch');
});

test('storybook integration: inspecting the co-op workshop never paints until a clean tap', async ({
  page,
}) => {
  await openSokoban(page, 'relay--together');
  await page.getByRole('button', { name: 'Take robot 1' }).tap();
  await page.getByText(/Choose a shift/).tap();
  await page.getByText('Build from this shift').tap();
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
      type: 'touchMove',
      touchPoints: [finger(1, 0.2), finger(2, 0.8)],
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
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeDisabled();
  const cell = page.getByTestId('relay-cell-8');
  await cell.press('0');
  await cell.tap();
  await expect(page.getByText('Place both robots.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo edit' }).tap();
  await expect(
    page.getByRole('button', { name: 'Save and play' })
  ).toBeEnabled();
});
