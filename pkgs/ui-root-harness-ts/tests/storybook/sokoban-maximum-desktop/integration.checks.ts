import { expect, test } from '../../../storybook/browser-test';
import { capture, openSokoban } from '../sokoban-overhaul/evidence';

const viewport = { width: 1440, height: 844 };
test.use({
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

// regression: sokoban-maximum-board-pushes-pad-off-screen
test('storybook integration: Sokoban 20x20 board keeps focus on the robot on a 1440x844 screen', async ({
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
    await expect(page.getByTestId('sokoban-move')).toHaveCount(0);
    const robot = board.getByRole('button', { name: 'Look closer' });
    await robot.click();
    const target = board.getByRole('button', { name: 'Show whole board' });
    await expect(target).toBeInViewport({ ratio: 1 });
    expect((await target.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    await target.click();
    await capture(page, info, `${story}-1440x844`);
  }
});

// regression: sokoban-desktop-pad-takes-board-room
test('storybook integration: Sokoban gives the warehouse the wide desktop playfield', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1318 });
  await openSokoban(page, 'puzzle--maximum-board');
  const board = await page.getByTestId('sokoban-board').boundingBox();
  if (!board) throw new Error('Board is missing');
  expect(board.width / 20).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('button', { name: 'Look closer' })).toHaveCount(
    0
  );
  await expect(page.getByTestId('sokoban-move')).toHaveCount(0);
  const stage = await page.locator('[data-game-slot="stage"]').boundingBox();
  const commands = await page
    .locator('[data-game-slot="controls"]')
    .boundingBox();
  expect(stage).not.toBeNull();
  expect(commands).not.toBeNull();
  if (stage === null || commands === null)
    throw new Error('Stage or command bar is missing');
  expect(board.width).toBeGreaterThanOrEqual(stage.height * 0.8);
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
