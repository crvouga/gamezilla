import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { center, input, type Point } from '../quoridor-gestures/native';
import { expectQuoridorStoryPasses } from '../quoridor-overhaul/evidence';

test.use({
  video: { mode: 'retain-on-failure', size: { width: 1440, height: 1024 } },
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

async function playFromBoard(page: Page, phone: boolean): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectQuoridorStoryPasses(
    page,
    'screens-games-quoridor-classic--direct-manipulation',
    'system'
  );
  const board = page.getByTestId('game-session-board');
  const cell = (id: string) => board.locator(`[data-cell="${id}"]`);
  const touch = await input(page, phone);
  const tap = (p: { x: number; y: number }) =>
    phone ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y);
  const d4 = await center(cell('d4'));
  const e5 = await center(cell('e5'));
  const step = e5.x - d4.x;
  const horizontal = { x: d4.x + step / 4, y: (d4.y + e5.y) / 2 };
  const vertical = { x: (d4.x + e5.x) / 2, y: d4.y - step / 4 };
  if (phone) await touch.touch('touchStart', [horizontal]);
  else {
    await page.mouse.move(horizontal.x, horizontal.y);
    await page.mouse.down();
  }
  await expect(cell('d4')).toHaveAttribute('data-preview-edge-top', 'true');
  expect(await center(cell('d4'))).toEqual(d4);
  expect(await center(cell('e5'))).toEqual(e5);
  if (phone) await touch.touch('touchEnd', []);
  else await page.mouse.up();
  await expect(cell('d4')).toHaveAttribute('data-edge-top', 'true');
  if (phone) await pressWithoutLifting(page, touch, vertical);
  else await tap(vertical);
  await expect(
    page.getByTestId('game-session-board-wall-status')
  ).toContainText('crosses');
  await touch.drag(vertical, { ...vertical, x: vertical.x + step * 2 });

  await expect(cell('f4')).toHaveAttribute('data-edge-right', 'true');
  await touch.drag(await center(cell('e1')), await center(cell('e4')));
  await expect(cell('e1')).toHaveAttribute('data-identity', 'one');
  await touch.drag(await center(cell('e1')), await center(cell('e2')));
  const pawn = cell('e2').locator('span').first();
  await expect(pawn).toHaveCSS('animation-name', 'quoridor-travel');
  expect(
    await cell('e2').evaluate((el) =>
      parseFloat(el.style.getPropertyValue('--travel-y'))
    )
  ).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await cell('e8').press('Enter');
  await expect(cell('e8')).toHaveAttribute('data-identity', 'two');
  await expect(cell('e8').locator('span').first()).toHaveCSS(
    'animation-name',
    'none'
  );
}

async function pressWithoutLifting(
  page: Page,
  touch: Awaited<ReturnType<typeof input>>,
  at: Point
): Promise<void> {
  const board = page.getByTestId('game-session-board');
  const status = page.getByTestId('game-session-board-wall-status');
  const guidance = (await status.textContent()) ?? '';
  const before = await board.boundingBox();
  await touch.touch('touchStart', [at]);
  await expect(status).not.toHaveText(guidance);
  expect((await board.boundingBox())?.y).toBe(before?.y);
  await touch.touch('touchEnd', []);
}

// regression: quoridor-pawn-animation-wrapper-offsets
// regression: quoridor-touch-confirmation-moves-gap
// regression: quoridor-touch-refusal-lifts-board
test('storybook integration: Quoridor gaps place both walls and a pawn travels from its previous square by touch', async ({
  page,
}) => {
  await playFromBoard(page, true);
});

test.describe('mouse', () => {
  test.use({ viewport: { width: 1440, height: 1024 }, hasTouch: false });
  for (const [variant, destination] of [
    ['classic', 'e8'],
    ['hill', 'b5'],
  ] as const) {
    test(`${variant} keeps pawn and gap input locked while reviewing the latest move`, async ({
      page,
    }) => {
      await expectQuoridorStoryPasses(
        page,
        `screens-games-quoridor-${variant}--direct-manipulation`
      );
      const board = page.getByTestId('game-session-board');
      const cell = (id: string) => board.locator(`[data-cell="${id}"]`);
      await cell('e2').click();
      await page.getByTestId('game-session-review-moves').click();
      const back = page.getByTestId('game-session-back-to-live');
      await expect(back).toBeVisible();
      const target = await center(cell(destination));
      await page.mouse.click(target.x, target.y);
      await expect(cell(destination)).not.toHaveAttribute(
        'data-tone',
        'occupied'
      );
      const d4 = await center(cell('d4'));
      const e5 = await center(cell('e5'));
      await page.mouse.move(d4.x + (e5.x - d4.x) / 4, (d4.y + e5.y) / 2);
      await page.mouse.down();
      await expect(board.locator('[data-preview-wall]')).toHaveCount(0);
      await page.mouse.up();
      await expect(board.locator('[data-wall]')).toHaveCount(0);
      await back.click();
      await cell(destination).click();
      await expect(cell(destination)).toHaveAttribute('data-tone', 'occupied');
    });
  }
  test('storybook integration: Quoridor gaps place both walls and a pawn travels from its previous square', async ({
    page,
  }) => {
    await playFromBoard(page, false);
  });
});

test('Hill commits one gap tap and accepts a destination tap at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await expectQuoridorStoryPasses(
    page,
    'screens-games-quoridor-hill--direct-manipulation'
  );
  const board = page.getByTestId('game-session-board');
  const d4 = await center(board.locator('[data-cell="d4"]'));
  const e5 = await center(board.locator('[data-cell="e5"]'));
  await page.touchscreen.tap(d4.x + (e5.x - d4.x) / 4, (d4.y + e5.y) / 2);
  await expect(board.locator('[data-cell="d4"]')).toHaveAttribute(
    'data-wall',
    'h'
  );
  await expect(
    page.locator(
      '[data-wall-piece],[data-quoridor-confirmation],[data-quoridor-tools]'
    )
  ).toHaveCount(0);
  const destination = board.locator('[data-cell="b5"]');
  await destination.tap();
  await expect(destination).toHaveAttribute('data-tone', 'occupied');
});
