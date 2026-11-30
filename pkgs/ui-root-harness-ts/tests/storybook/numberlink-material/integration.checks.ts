import { expect, test } from '@playwright/test';
import { capture, openStory } from '../numberlink-board/evidence';
import { verifyStoryScenario } from '../verify-story-scenario';

for (const width of [390, 1440]) {
  test(`storybook integration: numberlink-material icon and slate ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await openStory(page, 'games-shared-game-tile--linked-paths');
    const tiles = page.locator('[data-component="GameTile"]');
    await expect(tiles).toHaveCount(2);
    for (const tile of await tiles.all()) {
      await expect(tile).toHaveAttribute('aria-hidden', 'true');
      const box = await tile.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.width).toBe(box?.height);
      const miniature = tile.locator('span').first();
      await expect(miniature).toHaveCSS('transform', 'none');
    }
    // The icon and the large tile are one picture at two sizes; the sizes
    // themselves are the design's.
    const [icon, large] = await Promise.all([
      tiles.first().boundingBox(),
      tiles.last().boundingBox(),
    ]);
    expect(large?.width ?? 0).toBeGreaterThan(icon?.width ?? 0);
    await capture(page, info, 'matching-app-icons');
    await openStory(page, 'product-pathgridboard--states');
    const first = page.getByTestId('example-paths-cell-0');
    await first.focus();
    await expect(first).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(first).toHaveAttribute('data-connected', 'true');
    await expect(page.locator('[data-path]')).toHaveCount(6);
    await capture(page, info, 'slate-connected-endpoints');
  });
}

for (const width of [390, 1280]) {
  test(`storybook integration: numberlink-material comparable framing ${width}`, async ({
    page,
  }, info) => {
    for (const story of [
      'screens-games-numberlink-puzzle--in-progress',
      'games-shared-game-tile--motifs',
    ]) {
      await verifyStoryScenario(page, story, {
        width,
        height: width === 390 ? 844 : 800,
        globals: {},
        suffix: '',
      });
      await page.screenshot({
        path: info.outputPath(`${story}--${width}-dark.png`),
        fullPage: story === 'games-shared-game-tile--motifs',
        animations: 'disabled',
      });
    }
  });
}
