import { expect, test } from '../../../storybook/browser-test';
import { verifyStoryScenario } from '../verify-story-scenario';

for (const width of [390, 1440]) {
  for (const story of [
    'product-chessboard--initial',
    'screens-games-chess-board--early-game',
    'games-shared-game-tile--motifs',
    'games-shared-game-tile--chess-icon',
    'games-shared-game-tile--chess-row',
  ]) {
    test(`chess tabletop evidence ${story} ${width}`, async ({
      page,
    }, info) => {
      await verifyStoryScenario(page, story, {
        width,
        height: 844,
        globals: {},
        suffix: `-${width}`,
      });
      const surface = page
        .locator(
          story.startsWith('product-') || story.includes('chess-board')
            ? '[data-component="ChessBoard"]'
            : '[data-component="GameTile"]'
        )
        .first();
      await expect(surface).toBeVisible();
      await expect(surface).toBeInViewport({ ratio: 1 });
      await page.screenshot({
        path: info.outputPath('chess-tabletop.png'),
        animations: 'disabled',
      });
      await surface.screenshot({
        path: info.outputPath('chess-detail.png'),
        animations: 'disabled',
      });
    });
  }
}
