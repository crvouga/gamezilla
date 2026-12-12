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
      if (story.endsWith('hill--four-player-round')) {
        await expect(root.locator('[data-game-slot="coach"]')).toContainText(
          'Every player needs a path to the hill'
        );
      }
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

function courtPaint(el: Element, tile: boolean) {
  const style = (selector: string, pseudo?: string) => {
    const part = el.querySelector(selector);
    if (!part) throw new Error('Missing court part ' + selector);
    return getComputedStyle(part, pseudo);
  };
  return {
    bed: tile
      ? style(':scope > rect').fill
      : getComputedStyle(el).backgroundColor,
    square: tile
      ? style('rect[y="15"][width="10"]').fill
      : style('[data-cell="a5"]').backgroundColor,
    goal: tile
      ? style('rect[y="3"][width="10"]').fill
      : style('[data-cell="a9"]').backgroundColor,
    rail: tile
      ? style('g > rect[width="22"]').fill
      : style('[data-wall]', '::before').backgroundColor,
    seals: ['one', 'two'].map((id) => {
      const pawn = `[data-identity="${id}"]`;
      const face = tile ? style(pawn + ' circle') : style(pawn + ' > span');
      const mark = tile
        ? style(pawn + ' rect')
        : style(pawn + ' > span', '::before');
      return [
        tile ? face.fill : face.backgroundColor,
        tile ? mark.fill : mark.backgroundColor,
        mark.clipPath,
      ];
    }),
  };
}

test('Classic and its miniature share the court, walls and cut-out pawn seals', async ({
  page,
}) => {
  const scenario = { width: 390, height: 844, suffix: '', globals: {} };
  await verifyStoryScenario(
    page,
    'screens-games-quoridor-classic--your-turn',
    scenario
  );
  const court = await page
    .locator('[data-board-theme="quoridor"]')
    .evaluate(courtPaint, false);
  expect(court.seals[0]).not.toEqual(court.seals[1]);
  for (const seal of court.seals) expect(seal[2]).not.toBe('none');
  await verifyStoryScenario(
    page,
    'games-shared-game-tile--quoridor-icon',
    scenario
  );
  const tiles = page.locator('[data-motif="walls"] svg');
  await expect(tiles).toHaveCount(2);
  for (const tile of await tiles.all())
    expect(await tile.evaluate(courtPaint, true)).toEqual(court);
});
