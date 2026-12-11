import { expect, test } from '../../../storybook/browser-test';
import { capture, openSokoban } from '../sokoban-overhaul/evidence';

const viewport = { width: 1440, height: 844 };
test.use({
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

// regression: sokoban-maximum-board-pushes-pad-off-screen
test('storybook integration: Sokoban 20x20 board leaves the whole pad on a 1440x844 screen', async ({
  page,
}, info) => {
  for (const story of [
    'puzzle--maximum-board',
    'puzzle--dense-maximum-board',
  ]) {
    await openSokoban(page, story);
    const board = page.getByTestId('sokoban-board');
    await expect(board.getByRole('img')).toHaveCount(400);
    await expect(board).toBeInViewport({ ratio: 1 });
    for (const heading of ['up', 'left', 'down', 'right']) {
      const button = page.getByTestId(`sokoban-move-${heading}`);
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await capture(page, info, `${story}-1440x844`);
  }
});

// regression: sokoban-desktop-pad-takes-board-room
test('storybook integration: Sokoban gives the warehouse the wide desktop playfield', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1318 });
  await openSokoban(page, 'puzzle--maximum-board');
  const field = page.getByTestId('sokoban-playfield');
  const board = await page.getByTestId('sokoban-board').boundingBox();
  const controls = await field
    .locator('[data-playfield-slot="controls"]')
    .boundingBox();
  expect(board).not.toBeNull();
  expect(controls).not.toBeNull();
  if (board === null || controls === null)
    throw new Error('Playfield is missing');
  expect(board.x + board.width).toBeLessThanOrEqual(controls.x);
  expect(board.width).toBeGreaterThan(controls.width * 3);
  const stage = await page.locator('[data-game-slot="stage"]').boundingBox();
  const commands = await page
    .locator('[data-game-slot="controls"]')
    .boundingBox();
  expect(stage).not.toBeNull();
  expect(commands).not.toBeNull();
  if (stage === null || commands === null)
    throw new Error('Stage or command bar is missing');
  expect(commands.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
  expect(commands.y).toBeGreaterThanOrEqual(board.y + board.height - 1);
  const tops: number[] = [];
  for (const name of ['Undo', 'Redo', 'Restart', 'Progress']) {
    const box = await page
      .getByRole('button', { name, exact: true })
      .boundingBox();
    expect(box).not.toBeNull();
    if (box) tops.push(Math.round(box.y));
  }
  expect(tops.every((top) => top === tops[0])).toBe(true);
  const barAppearance = await page.evaluate(() => {
    const read = (selector: string) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return null;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        borderRadius: style.borderRadius,
        borderTopWidth: style.borderTopWidth,
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        boxShadow: style.boxShadow,
      };
    };
    return {
      top: read('[data-component="SpaceBar"]'),
      bottom: read('[data-game-slot="controls"]'),
    };
  });
  expect(barAppearance.top).not.toBeNull();
  expect(barAppearance.bottom).toEqual(barAppearance.top);
});
