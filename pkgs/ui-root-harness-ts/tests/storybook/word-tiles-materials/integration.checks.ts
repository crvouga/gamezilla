import { expect, test } from '@playwright/test';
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
          await expect(icon.locator('svg')).toContainText('A');
          await expect(icon.locator('svg')).toContainText('Z');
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
