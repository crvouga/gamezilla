// @io-wall-ok clock timers
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { timingTrace } from '../../../storybook/timing-trace';
import { openPong, recordPong } from '../pong-overhaul/evidence';
import { logSummary, logVideo } from '../pong-overhaul/log-evidence';
import { finishPongMetrics, startPongMetrics } from '../pong-overhaul/metrics';
import { startRenderingTrace } from './rendering-trace';

declare global {
  var reconnect: { clicked: number; interactive: number };
}

test.use({ video: 'retain-on-failure', trace: timingTrace });

const renderingTraces = new WeakMap<Page, () => Promise<string>>();
test.beforeEach(async ({ page }, info) => {
  if (info.title.includes('live rally 1440 run'))
    renderingTraces.set(page, await startRenderingTrace(page));
});
test.afterEach(async ({ page }, info) => {
  const finish = renderingTraces.get(page);
  if (!finish) return;
  renderingTraces.delete(page);
  await info.attach('renderer-trace', {
    body: await finish(),
    contentType: 'application/json',
  });
});

const paddleY = (page: Page) =>
  page
    .locator('rect[data-side="first"][data-controlled="true"]')
    .evaluate((element) => Number(element.getAttribute('y')));

const frames = (page: Page, count: number) =>
  page.evaluate(async (n) => {
    for (let frame = 0; frame < n; frame++)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
  }, count);

async function trackReconnectTiming(restore: Locator): Promise<void> {
  await restore.evaluate((button) => {
    const court = document.querySelector('[data-component="PaddleCourt"]');
    if (!court) throw new Error('Missing Pong court');
    const timing = { clicked: 0, interactive: 0 };
    window.reconnect = timing;
    button.addEventListener(
      'click',
      () => {
        timing.clicked = performance.now();
      },
      { capture: true }
    );
    new MutationObserver(() => {
      if (
        court.getAttribute('data-interactive') === 'true' &&
        !timing.interactive
      )
        timing.interactive = performance.now();
    }).observe(court, {
      attributes: true,
      attributeFilter: ['data-interactive'],
    });
  });
}

type RallyCondition = {
  width: number;
  height: number;
  cpuRate: number;
  run: number;
};

async function playLiveRally(
  page: Page,
  info: TestInfo,
  condition: RallyCondition
) {
  await page.setViewportSize(condition);
  await openPong(page, 'live-rally');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', {
    rate: condition.cpuRate,
  });
  const court = page.getByRole('application', { name: 'Pong court' });
  await startPongMetrics(page);
  await page.keyboard.down('ArrowDown');
  await frames(page, 3);
  await page.keyboard.up('ArrowDown');
  await expect(court).toBeFocused();
  const ball = page.getByTestId('game-session-board-ball');
  const ballAt = async () =>
    `${await ball.getAttribute('data-ball-x')},${await ball.getAttribute('data-ball-y')}`;
  const ballStart = await ballAt();
  await frames(page, 3);
  expect(await ballAt()).not.toBe(ballStart);
  for (const key of ['ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.down(key);
    await frames(page, 12);
    await page.keyboard.up(key);
  }
  for (let i = 0; i < 24; i++) {
    const key = i % 2 === 0 ? 'ArrowUp' : 'ArrowDown';
    await page.keyboard.down(key);
    await frames(page, 3);
    await page.keyboard.up(key);
    await frames(page, 1);
  }
  const box = await court.boundingBox();
  if (!box) throw new Error('Missing court geometry');
  await page.mouse.move(box.x + box.width / 4, box.y + box.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 4, box.y + box.height * 0.2, {
    steps: 30,
  });
  await page.mouse.up();
  await finishPongMetrics(page, info, condition.cpuRate);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.detach();
  if (condition.run === 1) {
    await recordPong(page, info, `live-rally-${condition.width}`);
    await logVideo(page, `live-rally-${condition.width}`);
  }
}

for (const condition of [
  { width: 390, height: 844, cpuRate: 4 },
  { width: 844, height: 390, cpuRate: 4 },
  { width: 1440, height: 900, cpuRate: 1 },
]) {
  for (const run of [1, 2, 3]) {
    if (condition.width === 1440 && run === 1) continue;
    test(`storybook integration: pong-overhaul live rally ${condition.width} run ${run}`, async ({
      page,
    }, info) => {
      await playLiveRally(page, info, { ...condition, run });
    });
  }
}

// regression: pong-rally-repaints-court-finish
test('storybook integration: pong-overhaul live rally 1440 run 1', async ({
  page,
}, info) => {
  await playLiveRally(page, info, {
    width: 1440,
    height: 900,
    cpuRate: 1,
    run: 1,
  });
});

test('storybook integration: pong-overhaul live rally releases a held key on blur', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPong(page, 'live-rally');
  await page.keyboard.down('ArrowDown');
  await frames(page, 10);
  const heldStart = await paddleY(page);
  await frames(page, 10);
  const heldEnd = await paddleY(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await frames(page, 6);
  const blurStart = await paddleY(page);
  await frames(page, 20);
  const blurEnd = await paddleY(page);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.down('ArrowUp');
  await frames(page, 10);
  const resumed = await paddleY(page);
  await page.keyboard.up('ArrowUp');
  const result = {
    movedWhileHeld: heldEnd > heldStart,
    stillAfterBlur: blurEnd === blurStart,
    movesAfterFreshPress: resumed < blurEnd,
    y: { heldStart, heldEnd, blurStart, blurEnd, resumed },
    method:
      'window blur dispatched in the page while ArrowDown stays physically down',
  };
  logSummary('PONG_BLUR', result);
  await info.attach('blur-release', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  expect(result.movedWhileHeld).toBe(true);
  expect(result.stillAfterBlur).toBe(true);
  expect(result.movesAfterFreshPress).toBe(true);
  await logVideo(page, 'live-rally-blur-release');
});

test('storybook integration: pong-overhaul reconnect returns control promptly', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPong(page, 'return-score-and-reconnect');
  const court = page.getByRole('application', { name: 'Pong court' });
  await court.focus();
  await page.keyboard.down('ArrowUp');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(court).toHaveAttribute('data-interactive', 'false');
  await expect(page.getByTestId('game-session-board-status')).toHaveAttribute(
    'data-stage',
    'reconnecting'
  );
  await page.keyboard.up('ArrowUp');
  const restore = page.getByRole('button', { name: 'Restore connection' });
  await trackReconnectTiming(restore);
  const before = await paddleY(page);
  await restore.click();
  await expect(court).toHaveAttribute('data-interactive', 'true');
  const held = await paddleY(page);
  await court.focus();
  await page.keyboard.press('ArrowUp');
  const after = await paddleY(page);
  const timing = await page.evaluate(() => window.reconnect);
  const result = {
    restoreToControlMs: timing.interactive - timing.clicked,
    stillUntilFreshPress: held === before,
    freshPressMoves: after < held,
  };
  logSummary('PONG_RECONNECT', result);
  await info.attach('reconnect-timing', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  await recordPong(page, info, 'reconnect-restored');
  expect(result.stillUntilFreshPress).toBe(true);
  expect(result.freshPressMoves).toBe(true);
  expect(result.restoreToControlMs).toBeLessThanOrEqual(16.7);
  await logVideo(page, 'reconnect-restored');
});
