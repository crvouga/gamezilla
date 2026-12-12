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

test('Classic and its miniature share the court, walls and cut-out pawn seals', async ({
  page,
}) => {
  const scenario = { width: 390, height: 844, suffix: '', globals: {} };
  await verifyStoryScenario(
    page,
    'screens-games-quoridor-classic--your-turn',
    scenario
  );
  const board = page.locator('[data-board-theme="quoridor"]');
  const court = await board.evaluate((el) => {
    const style = (selector: string, pseudo?: string) =>
      getComputedStyle(el.querySelector(selector)!, pseudo);
    return {
      bed: getComputedStyle(el).backgroundColor,
      square: style('[data-cell="a5"]').backgroundColor,
      goal: style('[data-cell="a9"]').backgroundColor,
      rail: style('[data-wall]', '::before').backgroundColor,
      seals: ['one', 'two'].map((id) => {
        const pawn = `[data-identity="${id}"] > span`;
        return [
          style(pawn).backgroundColor,
          style(pawn, '::before').backgroundColor,
          style(pawn, '::before').clipPath,
        ];
      }),
    };
  });
  expect(court.seals[0]).not.toEqual(court.seals[1]);
  await verifyStoryScenario(
    page,
    'games-shared-game-tile--quoridor-icon',
    scenario
  );
  const tiles = page.locator('[data-motif="walls"] svg');
  await expect(tiles).toHaveCount(2);
  for (const tile of await tiles.all()) {
    const miniature = await tile.evaluate((el) => {
      const style = (selector: string) =>
        getComputedStyle(el.querySelector(selector)!);
      return {
        bed: style(':scope > rect').fill,
        square: style('rect[y="15"][width="10"]').fill,
        goal: style('rect[y="3"][width="10"]').fill,
        rail: style('g > rect[width="22"]').fill,
        seals: ['one', 'two'].map((id) => {
          const pawn = `[data-identity="${id}"]`;
          return [
            style(pawn + ' circle').fill,
            style(pawn + ' rect').fill,
            style(pawn + ' rect').clipPath,
          ];
        }),
      };
    });
    expect(miniature).toEqual(court);
  }
});
