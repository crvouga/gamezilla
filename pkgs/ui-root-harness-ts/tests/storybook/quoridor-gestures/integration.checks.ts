import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  expectQuoridorStoryPasses,
  observeQuoridorInput,
} from '../quoridor-overhaul/evidence';
import { gestureMetrics, observeDragFrames } from './metrics';
import { center, input, type Point } from './native';

test.use({
  video: { mode: 'retain-on-failure', size: { width: 1440, height: 1024 } },
  trace: 'retain-on-failure',
});

type Session = {
  page: Page;
  phone: boolean;
  board: Locator;
  driver: Awaited<ReturnType<typeof input>>;
  capture: (name: string) => Promise<void>;
};

function cell(session: Session, id: string) {
  return session.board.locator(`[data-cell="${id}"]`);
}

async function zoomBoard(session: Session, anchor: Point, pinchAnchor: Point) {
  const { page, phone, driver } = session;
  if (phone) {
    await driver.touch('touchStart', [pinchAnchor]);
    await driver.touch('touchStart', [pinchAnchor, anchor]);
    await driver.touch('touchMove', [
      pinchAnchor,
      { x: anchor.x, y: anchor.y - 65 },
    ]);
    await driver.touch('touchEnd', []);
  } else {
    await page.mouse.move(anchor.x, anchor.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -160);
    await page.keyboard.up('Control');
  }
  await expect(page.getByRole('button', { name: 'Fit board' })).toBeVisible();
  const fixed = phone ? pinchAnchor : anchor;
  const projected = await center(cell(session, phone ? 'e2' : 'e5'));
  expect(Math.hypot(projected.x - fixed.x, projected.y - fixed.y)).toBeLessThan(
    3
  );
  await session.capture('magnified');
}

async function previewWall(session: Session, anchor: Point) {
  const { page, driver, board } = session;
  await driver.drag(anchor, { x: anchor.x + 55, y: anchor.y + 50 });
  await expect(cell(session, 'e1')).toHaveAttribute('data-identity', 'one');
  await page.getByTestId('game-session-board-coordinates').click();
  await page.getByTestId('game-session-board-mode-h').click();
  if (session.phone) await cell(session, 'e5').tap();
  else await cell(session, 'e5').click();
  await expect(cell(session, 'e5')).toHaveAttribute(
    'data-preview-edge-top',
    'true'
  );
  await expect(cell(session, 'e5')).toHaveAttribute('data-edge-top', 'false');
  await page.getByTestId('game-session-board-wall-cancel').click();
  await page.getByRole('button', { name: 'Fit board' }).click();
  await expect(board).toHaveCSS('transform', 'none');
  await page.getByTestId('game-session-board-mode-h').click();
  await driver.drag(
    await center(cell(session, 'c4')),
    await center(cell(session, 'd4')),
    async () => {
      await expect(cell(session, 'd4')).toHaveAttribute(
        'data-preview-edge-top',
        'true'
      );
      await session.capture('wall-under-pointer');
    }
  );
  await expect(
    page.getByTestId('game-session-board-wall-commit')
  ).toBeEnabled();
  await expect(cell(session, 'd4')).toHaveAttribute('data-edge-top', 'false');
  await page.getByTestId('game-session-board-wall-cancel').click();
}

async function movePawn(session: Session) {
  const { page, phone, driver } = session;
  await page.getByTestId('game-session-board-mode-move').click();
  const pawn = await center(cell(session, 'e1'));
  const destination = await center(cell(session, 'e2'));
  if (phone) {
    await driver.touch('touchStart', [pawn]);
    await driver.touch('touchMove', [destination]);
    await driver.touch('touchCancel', []);
    await expect(cell(session, 'e1')).toHaveAttribute('data-identity', 'one');
  }
  await driver.drag(pawn, destination, async () => {
    await expect(cell(session, 'e1')).toHaveAttribute('data-lifted', 'true');
    await session.capture('lifted-pawn');
  });
  await expect(cell(session, 'e2')).toHaveAttribute('data-identity', 'one');
  const travelling = cell(session, 'e2').locator('span').first();
  await expect(travelling).toHaveCSS('animation-name', 'quoridor-travel');
  expect(
    await travelling.evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).animationDuration)
    )
  ).toBeGreaterThan(0);
  await session.capture('pawn-arrived');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(travelling).toHaveCSS('animation-name', 'none');
}

for (const phone of [true, false]) {
  const viewport = phone
    ? { width: 390, height: 844 }
    : { width: 1440, height: 1024 };
  test.describe(phone ? 'phone Hill' : 'desktop Classic', () => {
    test.use({
      viewport,
      hasTouch: phone,
      contextOptions: { reducedMotion: 'no-preference' },
    });
    test('quoridor gestures: inspect, drag a wall preview, cancel and move a pawn', async ({
      page,
    }, info: TestInfo) => {
      await observeQuoridorInput(page);
      await observeDragFrames(page);
      await expectQuoridorStoryPasses(
        page,
        `screens-games-quoridor-${phone ? 'hill' : 'classic'}--direct-manipulation`,
        'system'
      );
      await expect(page.locator('[data-reduced-motion="true"]')).toHaveCount(0);
      const board = page.getByTestId('game-session-board');
      const box = await board.boundingBox();
      if (!box) throw new Error('Missing board');
      await info.attach('board-clip', {
        body: JSON.stringify(box),
        contentType: 'application/json',
      });
      const session: Session = {
        page,
        phone,
        board,
        driver: await input(page, phone),
        capture: async (name: string) =>
          info.attach(name, {
            body: await page.screenshot({ clip: box }),
            contentType: 'image/png',
          }),
      };
      const anchor = await center(cell(session, 'e5'));
      const pinchAnchor = await center(cell(session, 'e2'));
      await zoomBoard(session, anchor, pinchAnchor);
      await previewWall(session, anchor);
      await movePawn(session);
      await info.attach('gesture-input-metrics', {
        body: JSON.stringify(await gestureMetrics(page)),
        contentType: 'application/json',
      });
    });
  });
}
