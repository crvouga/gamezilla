import { expect, test } from '@playwright/test';

// regression: fab-host-reset-overrides-size
test('storybook integration: New space keeps its token type through the host reset at 390', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/iframe.html?id=screens-spaces-home--empty&viewMode=story');
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  const type = await page
    .locator('#storybook-root [data-testid="space-create"]')
    .evaluate((action) => {
      const own = getComputedStyle(action);
      const host = getComputedStyle(action.parentElement ?? document.body);
      return {
        size: own.fontSize,
        hostSize: host.fontSize,
      };
    });
  // The browser's own button text metrics never replace the inherited size.
  expect(type.size).toBe(type.hostSize);
});
