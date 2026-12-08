import { expect, type Page, test } from '@playwright/test';
import { retainEvidence } from '../../../word-tiles/retained-evidence';
import { openBattleStory } from '../../evidence';
import { defineInputChecks } from '../checks';
import { defineLockedInspectionChecks } from '../locked-checks';

const viewport = { width: 1440, height: 900 };
test.use({
  viewport,
  hasTouch: true,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test.describe('desktop', () => {
  defineInputChecks();
  defineLockedInspectionChecks();
});

function ancestorChain(element: Element): string[] {
  const chain: string[] = [];
  let node = element.parentElement;
  for (let depth = 0; depth < 1000; depth++) {
    if (!node) break;
    const box = node.getBoundingClientRect();
    chain.push(
      `${node.getAttribute('data-component') ?? node.tagName} top=${Math.round(box.top * 100) / 100} h=${Math.round(box.height * 100) / 100}`
    );
    node = node.parentElement;
  }
  return chain;
}

async function firstViewGeometry(page: Page): Promise<string> {
  const fire = page.getByTestId('game-session-board-fire');
  return JSON.stringify({
    viewport: page.viewportSize(),
    document: await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
    })),
    grid: await page
      .getByTestId('game-session-board-target-grid')
      .boundingBox(),
    fire: await fire.boundingBox(),
    seat: await page.getByTestId('game-session-seat-near').boundingBox(),
    controls: await page.locator('[data-game-slot="controls"]').boundingBox(),
    fireAncestors: await fire.evaluate(ancestorChain),
  });
}

async function expectFirstViewFits(page: Page, geometry: string) {
  await expect(
    page.getByTestId('game-session-board-target-grid'),
    geometry
  ).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByTestId('game-session-board-fire'),
    geometry
  ).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByTestId('game-session-seat-near'),
    geometry
  ).toBeInViewport({ ratio: 1 });
  await expect(
    page.locator('[data-game-slot="controls"]'),
    geometry
  ).toBeInViewport({ ratio: 1 });
}

test('storybook integration: battleship desktop first view fits target and confirmation', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await openBattleStory(
    page,
    'screens-games-battleship-board--your-turn',
    info
  );
  const grid = page.getByTestId('game-session-board-target-grid');
  const corner = page.getByTestId('game-session-board-target-j10');
  const fire = page.getByTestId('game-session-board-fire');
  const cancel = page.getByTestId('game-session-board-cancel-aim');
  const geometry = await firstViewGeometry(page);
  await retainEvidence(info, 'desktop-first-view-geometry.json', {
    body: geometry,
    contentType: 'application/json',
  });
  await expectFirstViewFits(page, geometry);
  const target = await grid.boundingBox();
  await page.screenshot({ path: info.outputPath('desktop-first-view.png') });
  await corner.click();
  await expect(fire).toHaveText('Fire at J10');
  await expect(fire).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeEnabled();
  expect(await grid.boundingBox()).toEqual(target);
  await retainEvidence(info, 'desktop-aim-geometry.json', {
    body: JSON.stringify({
      viewport: page.viewportSize(),
      target,
      j10: await corner.boundingBox(),
      fire: await fire.boundingBox(),
      cancel: await cancel.boundingBox(),
    }),
    contentType: 'application/json',
  });
  await page.screenshot({ path: info.outputPath('desktop-aim-j10.png') });
});

test('storybook integration: battleship desktop boards stay put when turns switch', async ({
  page,
}, info) => {
  const measureBoards = async (story: string) => {
    await openBattleStory(page, story, info);
    const own = await page
      .getByTestId('game-session-board-own-grid')
      .boundingBox();
    const target = await page
      .getByTestId('game-session-board-target-grid')
      .boundingBox();
    if (!own || !target) throw new Error(`${story}: missing Battleship grids`);
    return { own, target };
  };
  for (const size of [
    { width: 2560, height: 1318 },
    { width: 1440, height: 844 },
  ]) {
    await page.setViewportSize(size);
    const yourTurn = await measureBoards(
      'screens-games-battleship-board--your-turn'
    );
    for (const story of [
      'screens-games-battleship-board--waiting-for-opponent',
      'screens-games-battleship-board--won',
      'screens-games-battleship-board--lost',
    ]) {
      const next = await measureBoards(story);
      for (const grid of ['own', 'target'] as const) {
        expect(
          Math.abs(yourTurn[grid].y - next[grid].y),
          `${size.width}x${size.height} ${story} ${grid} y`
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(yourTurn[grid].height - next[grid].height),
          `${size.width}x${size.height} ${story} ${grid} height`
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(yourTurn[grid].width - next[grid].width),
          `${size.width}x${size.height} ${story} ${grid} width`
        ).toBeLessThanOrEqual(1);
      }
    }
  }
});
