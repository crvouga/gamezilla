import { expect, test } from '../../../storybook/browser-test';

test.use({ video: 'retain-on-failure', trace: 'retain-on-failure' });
test.afterEach(async ({ page }, info) => {
  const path = info.outputPath('compact-inset.png');
  await page.screenshot({ path });
  await info.attach('compact-inset.png', { path, contentType: 'image/png' });
});

for (const width of [320, 768, 1440]) {
  for (const policy of ['standard', 'narrow']) {
    test(`storybook integration: word-tiles shared compact inset ${policy} ${width} dark`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(
        `/iframe.html?id=templates-game-compact-inset--${policy}&viewMode=story`
      );
      await expect(page.locator('#storybook-root')).toHaveAttribute(
        'data-story-ready',
        'true'
      );
      const workspace = page.getByTestId('precision-workspace');
      const bounds = await workspace.boundingBox();
      expect(bounds).not.toBeNull();
      const inset = width < 1024 ? (policy === 'narrow' ? 4 : 16) : 0;
      expect(bounds?.x).toBe(inset);
      expect(bounds?.width).toBe(width - inset * 2);
      await expect(page.locator('[data-screen="precision-inset"]')).toHaveCount(
        1
      );
      expect(
        await workspace.evaluate((element) => {
          let scrolling = 0;
          let parent = element.parentElement;
          for (let depth = 0; depth < 512 && parent; depth++) {
            if (getComputedStyle(parent).overflowY === 'auto') scrolling += 1;
            parent = parent.parentElement;
          }
          return scrolling;
        })
      ).toBe(1);
    });
  }
}
