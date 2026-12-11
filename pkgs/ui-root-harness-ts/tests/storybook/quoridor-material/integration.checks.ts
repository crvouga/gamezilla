import { expect, test } from '../../../storybook/browser-test';
import { verifyStoryScenario } from '../verify-story-scenario';

const stories = [
  'screens-games-quoridor-classic--your-turn',
  'screens-games-quoridor-classic--place-a-wall',
  'screens-games-quoridor-hill--four-player-round',
  'games-shared-game-tile--quoridor-icon',
];

for (const width of [390, 1280]) {
  for (const story of stories) {
    test(`quoridor-material-evidence ${story} ${width}`, async ({
      page,
    }, info) => {
      await verifyStoryScenario(page, story, {
        width,
        height: 844,
        suffix: '',
        globals: {},
      });
      const root = page.locator('#storybook-root');
      await expect(root).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`${story}-${width}.png`),
        fullPage: true,
      });
      if (story.includes('game-tile')) {
        const icons = root.locator('[data-component="GameTile"]');
        await expect(icons).toHaveCount(2);
        for (const size of ['md', 'hero']) {
          await root
            .locator(`[data-component="GameTile"][data-size="${size}"]`)
            .screenshot({
              path: info.outputPath(`quoridor-icon-${size}-${width}.png`),
            });
        }
      }
    });
  }
}

// regression: quoridor-coordinate-guidance-clips-board
test('quoridor-material-evidence Classic coordinates stay visible at 390x844', async ({
  page,
}) => {
  await verifyStoryScenario(
    page,
    'screens-games-quoridor-classic--place-a-wall',
    {
      width: 390,
      height: 844,
      suffix: '',
      globals: {},
    }
  );
});

// regression: quoridor-hill-toolbar-wrap-clips-picker
test('quoridor-material-evidence Hill coordinates stay visible at 390x844', async ({
  page,
}) => {
  await verifyStoryScenario(
    page,
    'screens-games-quoridor-hill--four-player-round',
    {
      width: 390,
      height: 844,
      suffix: '',
      globals: {},
    }
  );
});
