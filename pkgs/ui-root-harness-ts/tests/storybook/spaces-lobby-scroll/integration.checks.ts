import { expect, test } from '../../../storybook/browser-test';

for (const [width, height] of [
  [390, 480],
  [1280, 480],
] as const) {
  // regression: spaces-lobby-does-not-scroll
  test(`storybook integration: the Spaces lobby scrolls when its spaces overflow at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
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
  });
}
