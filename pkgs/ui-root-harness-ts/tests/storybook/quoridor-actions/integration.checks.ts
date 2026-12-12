import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

for (const width of [390, 768, 1440]) {
  test(`storybook integration: mandatory Hill pass remains readable at ${width} dark`, async ({
    page,
  }) => {
    await checkReadout(page, width);
  });
}

async function checkReadout(page: Page, width: number) {
  await page.setViewportSize({
    width,
    height: width === 390 ? 844 : width === 768 ? 1024 : 900,
  });
  await page.goto(
    `/iframe.html?id=screens-games-quoridor-hill--must-pass&viewMode=story`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  const pass = page.getByRole('button', { name: /pass turn/i });
  await expect(pass).toBeEnabled();
  const geometry = await pass.evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    const bar = button.closest('[data-testid$="-tools"]');
    if (bar === null) throw new Error('Pass action has no command bar');
    const outer = bar.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(button);
    const text = range.getBoundingClientRect();
    return {
      first: bar.querySelector('button') === button,
      contained:
        bounds.left >= outer.left &&
        bounds.right <= outer.right &&
        bounds.top >= outer.top &&
        bounds.bottom <= outer.bottom,
      readable:
        text.left >= bounds.left &&
        text.right <= bounds.right &&
        text.top >= bounds.top &&
        text.bottom <= bounds.bottom,
      withinWidth: bounds.left >= 0 && bounds.right <= window.innerWidth,
      withinHeight: bounds.top >= 0 && bounds.bottom <= window.innerHeight,
    };
  });
  expect(geometry).toEqual({
    first: true,
    contained: true,
    readable: true,
    withinWidth: true,
    withinHeight: true,
  });
  await expect(page.locator('[data-testid$="-tools"] button')).toHaveCount(1);
  for (const id of ['mode-move', 'mode-h', 'mode-v'])
    await expect(page.getByTestId(`game-session-board-${id}`)).toHaveCount(0);
  await checkPawnFocus(page);
  await expect(pass).toBeEnabled();
  const status = page.getByTestId('game-session-status');
  await expect(status).toBeVisible();
  await expect(status).toContainText(
    'No pawn move or wall is legal. Pass your turn.'
  );
}

// regression: storybook-hill-tools-observation
test('storybook integration: mandatory Hill pass has the sole legal command at 390', async ({
  page,
}) => {
  await checkReadout(page, 390);
});

test.afterEach(async ({ page }, testInfo) => {
  await page.screenshot({
    path: testInfo.outputPath('actual.png'),
    fullPage: true,
  });
});

async function checkPawnFocus(page: Page) {
  const squares = page
    .getByRole('group', { name: 'Quoridor board, nine columns and nine rows' })
    .getByRole('button');
  await expect(squares).toHaveCount(81);
  const available = squares.and(page.locator('[aria-disabled="false"]'));
  await expect(available).toHaveCount(4);
  for (const pawn of await available.all())
    await expect(pawn).toHaveAccessibleName(/toggle pawn focus/);
  await available.first().click();
  await expect(page.getByTestId('game-session-board')).not.toHaveCSS(
    'transform',
    'none'
  );
  await available.first().click();
}
