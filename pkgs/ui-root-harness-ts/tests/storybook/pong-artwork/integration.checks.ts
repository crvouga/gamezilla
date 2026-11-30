// @io-wall-ok — hosted artwork evidence adapter.
import { expect, test } from '@playwright/test';
import { verifyStoryScenario } from '../verify-story-scenario';

for (const sample of [
  { width: 390, story: 'pong-row-icon', size: 40 },
  { width: 390, story: 'pong-app-icon', size: 112 },
  { width: 1280, story: 'pong-app-icon', size: 128 },
]) {
  test(`pong-artwork ${sample.story} ${sample.width}`, async ({
    page,
  }, info) => {
    await verifyStoryScenario(page, `games-shared-game-tile--${sample.story}`, {
      width: sample.width,
      height: 844,
      globals: {},
      suffix: '',
    });
    const tile = page.locator('[data-component="GameTile"]');
    await expect(tile).toBeVisible();
    const bounds = await tile.boundingBox();
    expect(bounds?.width).toBe(sample.size);
    expect(bounds?.height).toBe(sample.size);
    await tile.screenshot({
      path: info.outputPath(`pong-icon-${sample.size}.png`),
    });
  });
}
