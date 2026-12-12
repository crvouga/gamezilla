import type { CDPSession, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../../storybook/browser-test';
import {
  markEvidencePhase,
  observeInput,
  openStory,
  recordEvidence,
} from '../../word-tiles/evidence';
import { retainEvidence } from '../../word-tiles/retained-evidence';
import {
  assertPlacement,
  centerCell,
  point,
  rackTile,
  viewport,
} from '../board-targets';
import { measureGestures, saveGestures } from '../gesture-evidence';
import {
  expectRackRelease,
  observeTouches,
  saveTouches,
} from './touch-evidence';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  contextOptions: { reducedMotion: 'reduce' },
  video: 'retain-on-failure',
  trace: 'retain-on-failure',
});
test.beforeEach(async ({ page }) => {
  await observeInput(page);
  await observeTouches(page);
});
test.afterEach(async ({ page }, info) => {
  await saveTouches(page, info);
  await recordEvidence(page, info);
});

type Finger = { x: number; y: number; id: number };

function touchSender(cdp: CDPSession) {
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    ...touchPoints: Finger[]
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
}

function fingerAt(
  anchor: { x: number; y: number },
  id: number,
  dx: number,
  dy = 0
): Finger {
  return { id, x: anchor.x + dx, y: anchor.y + dy };
}

async function retainViewport(
  page: Page,
  info: TestInfo,
  name: string
): Promise<void> {
  await retainEvidence(info, name, {
    body: await viewport(page).screenshot(),
    contentType: 'image/png',
  });
}

test('storybook integration: word-tiles gesture phone interrupted pickup and drop', async ({
  page,
}, info) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 2,
  });
  await openStory(page, 'four-player-match');
  await measureGestures(page);
  await retainViewport(page, info, 'opening-board.png');
  const touch = touchSender(cdp);
  const anchor = await point(centerCell(page));
  const finger = (id: number, dx: number, dy = 0) =>
    fingerAt(anchor, id, dx, dy);
  const src = { ...(await point(rackTile(page))), id: 1 };
  const dest = { ...(await point(centerCell(page))), id: 1 };
  await markEvidencePhase(page, 'gesture-drag');
  for (const finish of ['second finger', 'cancel', 'place']) {
    await touch('touchStart', src);
    await touch('touchMove', {
      x: (src.x + dest.x) / 2,
      y: (src.y + dest.y) / 2,
      id: 1,
    });
    await touch('touchMove', dest);
    await expect(centerCell(page)).toHaveAttribute('data-drop-target', 'true');
    if (finish === 'second finger')
      await touch('touchStart', dest, finger(2, 50));
    await touch(finish === 'cancel' ? 'touchCancel' : 'touchEnd');
    if (finish !== 'place')
      await expect(centerCell(page)).toHaveAttribute('data-state', 'empty');
  }
  await assertPlacement(page);
  await saveGestures(page, info);
  await expect(centerCell(page).locator('span').first()).toHaveCSS(
    'animation-name',
    'none'
  );
  await retainViewport(page, info, 'placed.png');
  await expectRackRelease(page);
});

// regression: word-tiles-tap-after-fast-drag
test('storybook integration: word-tiles gesture phone selects another tile immediately after a rack drop', async ({
  page,
}) => {
  await openStory(page, 'four-player-match');
  const cdp = await page.context().newCDPSession(page);
  const source = await point(rackTile(page));
  const destination = await point(centerCell(page));
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [source],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [destination],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });

  await assertPlacement(page);
  await expectRackRelease(page);
  const nextTile = page.getByTestId('game-session-board-rack-0');
  await nextTile.tap();
  await expect(nextTile).toHaveAttribute('aria-pressed', 'true');
  await nextTile.tap();
  await expect(nextTile).toHaveAttribute('aria-pressed', 'false');
});

test('scrolling past the star with a selected tile leaves the draft empty', async ({
  page,
}) => {
  await openStory(page, 'four-player-match');
  const cdp = await page.context().newCDPSession(page);
  const touch = touchSender(cdp);
  await rackTile(page).tap();
  const anchor = await point(centerCell(page));
  const offset = () => viewport(page).evaluate((clip) => clip.scrollLeft);
  const before = await offset();
  await touch('touchStart', fingerAt(anchor, 1, 0));
  for (const dx of [15, 35, 60, 90]) {
    await touch('touchMove', fingerAt(anchor, 1, dx));
  }
  await touch('touchEnd');
  await expect.poll(offset).toBeLessThan(before);
  await expect(rackTile(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cell][data-state="tentative"]')).toHaveCount(
    0
  );
});

// regression: word-tiles-pinch-midpoint-snaps
// regression: word-tiles-phone-fit-after-drop
test('a two-finger gesture around h8 keeps the drop target and the rack usable', async ({
  page,
}) => {
  await openStory(page, 'four-player-match');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 2,
  });
  const touch = touchSender(cdp);
  const anchor = await point(centerCell(page));
  await touch('touchStart', fingerAt(anchor, 1, -24), fingerAt(anchor, 2, 24));
  for (const span of [32, 40, 48, 40, 32, 24]) {
    await touch(
      'touchMove',
      fingerAt(anchor, 1, -span),
      fingerAt(anchor, 2, span)
    );
  }
  await touch('touchEnd');
  await expect
    .poll(() =>
      page.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.closest('[data-cell]')
            ?.getAttribute('data-cell'),
        anchor
      )
    )
    .toBe('h8');
  await expect(centerCell(page)).toHaveAttribute('data-state', 'empty');
  const source = await point(rackTile(page));
  await touch('touchStart', fingerAt(source, 1, 0));
  await touch('touchMove', fingerAt(anchor, 1, 0));
  await touch('touchEnd');
  await assertPlacement(page);
  await expect(viewport(page)).toHaveAttribute('data-enlarged', 'true');
  const slot = await point(rackTile(page));
  await touch('touchStart', fingerAt(slot, 1, 0));
  await touch('touchMove', fingerAt(slot, 1, 16));
  await touch('touchEnd');
  await assertPlacement(page);
  await rackTile(page).tap();
  await expect(centerCell(page)).toHaveAttribute('data-state', 'empty');
  await expect(rackTile(page)).toHaveAttribute('data-placed', 'false');
  await expect(rackTile(page)).toHaveAttribute('aria-pressed', 'false');
});
