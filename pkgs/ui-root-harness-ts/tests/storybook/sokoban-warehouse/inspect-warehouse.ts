import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import { counts, openSokoban } from '../sokoban-overhaul/evidence';

async function frame(board: Locator) {
  const box = await board.boundingBox();
  if (!box) throw new Error('Playable board has no bounds');
  return box;
}

async function photograph(board: Locator, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await board.screenshot({ path, animations: 'disabled' });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function playToDelivery(page: Page, board: Locator, info: TestInfo) {
  await board.press('ArrowRight');
  await board.press('ArrowRight');
  await counts(page, 2, 2);
  const filled = board.locator('[data-tone="settled"]');
  await expect(filled).toHaveCount(1);
  await photograph(board, info, 'delivered');
  await board.press('ArrowRight');
  await counts(page, 3, 3);
  await expect(filled).toHaveCount(0);
  await expect(board.getByRole('img', { name: /E4:.*worker/i })).toBeVisible();
  await photograph(board, info, 'worker-on-bay');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await counts(page, 2, 2);
  await expect(filled).toHaveCount(1);
}

async function swipe(page: Page, board: Locator) {
  const box = await frame(board);
  const finger = (id: number, x: number) => ({
    id,
    x: box.x + x * box.width,
    y: box.y + box.height / 2,
  });
  const touch = await page.context().newCDPSession(page);
  try {
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      touchPoints: ReturnType<typeof finger>[]
    ) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [finger(1, 0.35)]);
    await send('touchStart', [finger(1, 0.35), finger(2, 0.65)]);
    await send('touchCancel', []);
    await counts(page, 0, 0);
    await send('touchStart', [finger(1, 0.25)]);
    await send('touchMove', [finger(1, 0.65)]);
    await send('touchEnd', []);
    await counts(page, 1, 1);
  } finally {
    await touch.detach();
  }
}

async function desktop(page: Page, board: Locator) {
  const wheelAllowed = await board.evaluate((element) =>
    [false, true].every((ctrlKey) =>
      element.dispatchEvent(
        new WheelEvent('wheel', {
          ctrlKey,
          deltaY: -100,
          cancelable: true,
          bubbles: true,
        })
      )
    )
  );
  expect(wheelAllowed).toBe(true);
  await counts(page, 0, 0);
  await board.getByRole('button', { name: /Push C4:.*crate/i }).press('Enter');
  await counts(page, 1, 1);
}

export async function inspectWarehouse(
  page: Page,
  info: TestInfo,
  input: 'touch' | 'desktop'
) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openSokoban(page, 'puzzle--fresh', 'system');
  const board = page.getByTestId('sokoban-board');
  if (input === 'touch') await swipe(page, board);
  else await desktop(page, board);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await counts(page, 0, 0);
  const crate = board.locator('[data-tone="object"]').first();
  await expect(crate).toHaveCSS('transition-duration', '0.12s');
  await playToDelivery(page, board, info);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(crate).toHaveCSS('transition-duration', '0s');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await counts(page, 1, 1);
  await expect(board.locator('[data-tone="settled"]')).toHaveCount(0);
}
