import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

async function expectLobbyScrolls(
  page: Page,
  width: number,
  height: number
): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(
    '/iframe.html?id=screens-spaces-home--populated&viewMode=story'
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  const scroller = page.locator(
    '#storybook-root [data-component="ScreenBodyScrollView"]'
  );
  const box = await scroller.evaluate((node) => ({
    bottom: node.getBoundingClientRect().bottom,
    clientHeight: node.clientHeight,
    scrollHeight: node.scrollHeight,
  }));
  expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
  expect(box.bottom).toBeLessThanOrEqual(height);
  await scroller.hover();
  await page.mouse.wheel(0, 400);
  await expect
    .poll(() => scroller.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
}

// regression: spaces-lobby-does-not-scroll
test('storybook integration: the Spaces lobby scrolls when its spaces overflow at 390x480', async ({
  page,
}) => {
  await expectLobbyScrolls(page, 390, 480);
});

// regression: spaces-lobby-does-not-scroll
test('storybook integration: the Spaces lobby scrolls when its spaces overflow at 1280x480', async ({
  page,
}) => {
  await expectLobbyScrolls(page, 1280, 480);
});
