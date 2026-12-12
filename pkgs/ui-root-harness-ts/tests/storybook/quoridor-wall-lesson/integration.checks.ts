import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import { expectQuoridorStoryPasses } from '../quoridor-overhaul/evidence';

async function tapWallGap(page: Page, touch: boolean) {
  const square = (cell: string) =>
    page.getByTestId(`practice-board-action-${cell}`);
  await square('d6').scrollIntoViewIfNeeded();
  const lower = await square('d6').boundingBox();
  const upper = await square('d7').boundingBox();
  if (!lower || !upper)
    throw new Error('The d6 and d7 squares must be visible');
  const x = lower.x + lower.width * 0.75;
  const y = (upper.y + upper.height + lower.y) / 2;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

test('storybook integration: Quoridor wall lesson story places the wall', async ({
  page,
}) => {
  await expectQuoridorStoryPasses(
    page,
    'screens-game-home-how-to-play--place-a-wall'
  );
  await expect(page.getByTestId('practice-next')).toBeEnabled();
});

for (const [mode, goal] of [
  ['quoridor', 'Move to e9'],
  ['quoridor-hill', 'star on e5'],
] as const) {
  const touch = mode === 'quoridor-hill';
  test.describe(mode, () => {
    test.use({
      hasTouch: touch,
      viewport: touch
        ? { width: 390, height: 844 }
        : { width: 1080, height: 1000 },
    });
    test('storybook integration: Quoridor wall lesson advances after a direct placement and retry', async ({
      page,
    }, info) => {
      await page.goto(
        `/iframe.html?id=screens-game-home-how-to-play--first-move&args=gameId:${mode}&viewMode=story`
      );
      const ui = (id: string) => page.getByTestId(`practice-${id}`);
      const next = ui('next');
      const prompt = ui('prompt');
      const d6 = ui('board-action-d6');
      const e6 = ui('board-action-e6');
      await ui('board-action-e2').click();
      await next.click();
      await expect(prompt).toContainText('gap above the right half of d6');
      await page.getByTestId('practice-board-coordinates').press('Enter');
      await page.getByTestId('practice-board-mode-h').press('Enter');
      await page.getByTestId('practice-board-action-d6h').press('Enter');
      await expect(next).toHaveCount(0);
      await ui('retry').click();
      if (
        await page
          .getByRole('button', { name: 'Done', exact: true })
          .isVisible()
      )
        await page.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(d6).not.toHaveAttribute('data-preview-edge-top', 'true');
      await expect(d6).not.toHaveAttribute('data-edge-top', 'true');
      await tapWallGap(page, touch);
      await expect(d6).toHaveAttribute('data-edge-top', 'true');
      await expect(e6).toHaveAttribute('data-edge-top', 'true');
      await expect(prompt).toContainText('The wall blocks two crossings');
      await expect(next).toBeEnabled();
      await prompt.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath(`${mode}-placed.png`) });
      await next.click();
      await expect(prompt).toContainText(goal);
      await page.screenshot({ path: info.outputPath(`${mode}-next.png`) });
    });
  });
}

test('Classic route analysis keeps the lesson explanation clear of the desktop controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(
    '/iframe.html?id=screens-game-home-how-to-play--first-move&args=gameId:quoridor&viewMode=story'
  );
  await page.getByTestId('practice-syllabus').click();
  await page.getByTestId('practice-lesson-7').click();
  await page.getByTestId('compare-routes').click();
  await page.getByTestId('route-1').click();
  const anchor = await page
    .getByTestId('practice-board-action-e5')
    .boundingBox();
  const above = await page
    .getByTestId('practice-board-action-e6')
    .boundingBox();
  if (!anchor || !above) throw new Error('Missing wall gap');
  await page.mouse.move(
    anchor.x + anchor.width * 0.75,
    (anchor.y + above.y + above.height) / 2
  );
  await page.mouse.down();
  await expect(page.getByTestId('route-1')).toContainText('6→8');
  const detail = await page.getByTestId('practice-explanation').boundingBox();
  const controls = await page
    .locator('[data-game-slot="controls"]')
    .boundingBox();
  if (!detail || !controls) throw new Error('Expected both lesson panels');
  expect(detail.y + detail.height).toBeLessThanOrEqual(controls.y);
  await page.mouse.up();
  await expect(page.getByTestId('practice-next')).toBeEnabled();
});

test.describe('touch wall release', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('a winning gap release cannot click through to the completion dialog', async ({
    page,
  }) => {
    await page.goto(
      '/iframe.html?id=screens-game-home-how-to-play--first-move&args=gameId:quoridor-hill&viewMode=story'
    );
    await page.getByTestId('practice-syllabus').tap();
    await page.getByTestId('practice-lesson-7').tap();
    await page.getByTestId('compare-routes').tap();
    await page.getByTestId('route-2').tap();
    const get = (id: string) =>
      page.getByTestId('practice-board-action-' + id).boundingBox();
    const bottom = await get('e5');
    const top = await get('e6');
    if (!bottom || !top) throw new Error('Missing lesson gap');
    const cdp = await page.context().newCDPSession(page);

    const x = bottom.x + bottom.width * 0.75;
    const y = (bottom.y + top.y + top.height) / 2;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1 }],
    });
    await expect(page.getByTestId('route-2')).toContainText('2→6');
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await expect(page.getByTestId('practice-next')).toBeEnabled();
    await page.getByTestId('practice-next').tap();
    await expect(page.getByTestId('practice-prompt')).toContainText(
      'A rival can win'
    );
  });
});
