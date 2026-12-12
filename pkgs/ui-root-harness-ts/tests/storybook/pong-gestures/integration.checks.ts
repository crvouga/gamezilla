import { writeFile } from 'node:fs/promises';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { openPong } from '../pong-overhaul/evidence';

test.use({
  video: { mode: 'retain-on-failure', size: { width: 1440, height: 900 } },
});

async function bounds(element: Locator) {
  const rect = await element.boundingBox();
  if (!rect) throw new Error('Pong court is missing');
  return rect;
}

async function recordBoard(court: Locator, info: TestInfo, name: string) {
  await court.screenshot({ path: info.outputPath(`${name}.png`) });
  await writeFile(
    info.outputPath('court-bounds.json'),
    JSON.stringify(await bounds(court))
  );
}

async function steer(page: Page, info: TestInfo, reduced: boolean) {
  await page.emulateMedia({
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await openPong(page, 'paddle-movement');
  const court = page.getByRole('application', { name: 'Pong court' });
  const paddle = court.locator(
    'rect[data-side="first"][data-controlled="true"]'
  );
  const fit = await bounds(court);
  await recordBoard(court, info, 'released');
  const x = fit.x + fit.width / 4;
  const touch =
    page.viewportSize()?.width === 390
      ? await page.context().newCDPSession(page)
      : undefined;
  if (touch)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: fit.y + fit.height * 0.4 }],
    });
  else {
    await page.mouse.move(x, fit.y + fit.height * 0.4);
    await page.mouse.down();
  }
  const before = Number(await paddle.getAttribute('y'));
  if (touch) {
    for (let i = 1; i <= 12; i++)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: fit.y + fit.height * (0.4 + (0.32 * i) / 12) }],
      });
  } else await page.mouse.move(x, fit.y + fit.height * 0.72, { steps: 12 });
  expect(Number(await paddle.getAttribute('y'))).toBeGreaterThan(before);
  await expect(court).toHaveAttribute('data-held-first', 'true');
  const timing = await paddle.evaluate((p) =>
    parseFloat(getComputedStyle(p).transitionDuration)
  );
  expect(timing > 0).toBe(!reduced);
  await recordBoard(court, info, 'held');
  if (touch) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: [],
    });
    await touch.detach();
  } else await page.mouse.up();
  await expect(court).toHaveAttribute('data-held-first', 'false');
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`storybook integration: pong-overhaul gestures ${viewport.width}`, () => {
    test.use({
      viewport,
      hasTouch: viewport.width === 390,
    });
    test('watching leaves browser gestures available and shows the whole court', async ({
      page,
    }) => {
      await openPong(page, 'watching');
      const court = page.getByRole('application', { name: 'Pong court' });
      await expect(court).toHaveCSS('touch-action', 'auto');
      await expect(court.getByRole('button')).toHaveCount(0);
      const drawing = court.locator('svg[data-testid$="-drawing"]');
      const before = await bounds(drawing);
      await court.click();
      expect(await bounds(drawing)).toEqual(before);
      await expect(drawing).toBeInViewport({ ratio: 0.99 });
    });
    test('name the controlled end before the serve', async ({ page }, info) => {
      await openPong(page, 'countdown');
      const court = page.getByRole('application', { name: 'Pong court' });
      await expect(
        court.locator('[data-testid$="-first-gesture"]')
      ).toContainText('Left paddle');
      await recordBoard(court, info, 'serve');
    });
    test('steer without lagging the pointer', ({ page }, info) =>
      steer(page, info, false));
    test('steer with reduced motion', ({ page }, info) =>
      steer(page, info, true));
  });
}

test('storybook integration: pong-overhaul court refits after rotation, font and score changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPong(page, 'watching');
  const court = page.getByRole('application', { name: 'Pong court' });
  const drawing = court.locator('svg[data-testid$="-drawing"]');
  await expect(page.locator('[data-board-fits="itself"]')).toHaveCount(1);
  await page.setViewportSize({ width: 844, height: 390 });
  const score = page.locator('[data-testid$="-court-score-first"]');
  await expect(score).toBeVisible();
  const initial = await bounds(drawing);
  const oldScore = await bounds(score);
  await score.evaluate((element) => {
    element.textContent = '99';
    if (element instanceof HTMLElement) element.style.fontSize = '32px';
  });
  const newScore = await bounds(score);
  expect(newScore.height).toBeGreaterThan(oldScore.height);
  expect(newScore.width).toBeGreaterThan(oldScore.width);
  expect(newScore.y + newScore.height).toBeLessThanOrEqual(
    (await bounds(drawing)).y
  );
  await expect(drawing).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 844, height: 350 });
  await expect
    .poll(async () => (await bounds(drawing)).height)
    .toBeLessThan(initial.height);
  await expect(score).toBeInViewport({ ratio: 0.99 });
  await expect(drawing).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(drawing).toBeInViewport({ ratio: 0.99 });
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
]) {
  test(`storybook integration: pong-overhaul point and serve preserve court bounds at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openPong(page, 'live-rally');
    const court = page.getByRole('application', { name: 'Pong court' });
    const drawing = court.locator('svg[data-testid$="-drawing"]');
    const initial = await bounds(drawing);
    const countdown = court.locator('[data-stage="countdown"]');
    await page.keyboard.press('ArrowDown');
    await expect(countdown).toBeVisible();
    expect(await bounds(drawing)).toEqual(initial);
    await expect(countdown).toBeHidden();
    expect(await bounds(drawing)).toEqual(initial);
  });
}
