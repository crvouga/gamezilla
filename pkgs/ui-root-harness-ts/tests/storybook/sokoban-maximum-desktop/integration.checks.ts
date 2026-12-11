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
  expect(commands.x).toBeGreaterThanOrEqual(controls.x + controls.width - 1);
  expect(commands.y + commands.height).toBeLessThanOrEqual(1318);
  for (const name of ['Undo', 'Redo', 'Restart', 'Progress'])
    await expect(
      page.getByRole('button', { name, exact: true })
    ).toBeInViewport({ ratio: 1 });
  for (const bar of [
    '[data-component="SpaceBar"]',
    '[data-game-slot="controls"]',
  ]) {
    await expect(page.locator(bar)).toHaveCSS('background-image', 'none');
    await expect(page.locator(bar)).toHaveCSS('box-shadow', 'none');
  }
});
