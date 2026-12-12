import { expect, test } from '../../../storybook/browser-test';
import { verifyStoryScenario } from '../verify-story-scenario';

for (const width of [390, 1440]) {
  for (const story of [
    'screens-games-word-tiles-board--your-turn',
    'games-shared-game-tile--motifs',
    'games-word-tiles-artwork--row',
    'games-word-tiles-artwork--app-icon',
  ]) {
    test(`storybook integration: word-tiles materials ${story} ${width}`, async ({
      page,
    }, info) => {
      try {
        await verifyStoryScenario(page, story, {
          width,
          height: 900,
          suffix: `-${width}`,
          globals: { theme: 'dark' },
        });
        const root = page.locator('#storybook-root');
        if (story.includes('artwork')) {
          const icon = root.locator('[data-component="GameTile"]');
          await expect(icon).toBeVisible();
          await expect(icon).toHaveAttribute('aria-hidden', 'true');
          await expect(icon.locator('svg text')).toHaveText([
            'C',
            '3',
            'A',
            '1',
            'T',
            '1',
          ]);
          const cover = await icon.locator(':scope > span').evaluate((node) => {
            const paint = getComputedStyle(node, '::after');
            return {
              image: paint.backgroundImage,
              color: paint.backgroundColor,
            };
          });
          expect(cover).toEqual({ image: 'none', color: 'rgba(0, 0, 0, 0)' });
          await icon.screenshot({
            path: info.outputPath('word-tiles-icon.png'),
          });
        }
      } finally {
        await page.screenshot({
          path: info.outputPath('word-tiles-materials.png'),
          fullPage: true,
          animations: 'disabled',
        });
      }
    });
  }
}

// regression: word-tiles-artwork-opaque-finish
test('storybook integration: word-tiles materials row artwork has no opaque cover', async ({
  page,
}) => {
  await verifyStoryScenario(page, 'games-word-tiles-artwork--row', {
    width: 390,
    height: 900,
    suffix: '',
    globals: { theme: 'dark' },
  });
  const cover = await page
    .locator('[data-component="GameTile"] > span')
    .evaluate((node) => {
      const paint = getComputedStyle(node, '::after');
      return { image: paint.backgroundImage, color: paint.backgroundColor };
    });
  expect(cover).toEqual({ image: 'none', color: 'rgba(0, 0, 0, 0)' });
});
