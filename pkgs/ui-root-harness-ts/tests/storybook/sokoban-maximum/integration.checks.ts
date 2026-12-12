import { expect, test } from '../../../storybook/browser-test';
import { timingTrace } from '../../../storybook/timing-trace';
import {
  accessibility,
  capture,
  counts,
  openSokoban,
} from '../sokoban-overhaul/evidence';
import { measureSokoban } from '../sokoban-overhaul/responsiveness';

const viewport = { width: 390, height: 844 };
test.use({
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: timingTrace,
});

test('storybook integration: Sokoban maximum board input and frame evidence', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--maximum-board');
  const board = page.getByTestId('sokoban-board');
  await expect(board.getByRole('img')).toHaveCount(400);
  await capture(page, info, 'maximum-board');
  await board.press('ArrowRight');
  await board.press('ArrowRight');
  await counts(page, 2, 2);
  await expect(page.getByTestId('sokoban-solved')).toHaveText(
    'All crates are on goals'
  );
  await measureSokoban(page, info, 4);
  await capture(page, info, 'maximum-board-after-movement');
  await accessibility(page, info);
});

// regression: sokoban-move-rebuilds-every-tile
// regression: profile-wait-rule-restyles-every-page
test('storybook integration: Sokoban dense maximum board input and frame evidence', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--dense-maximum-board');
  const board = page.getByTestId('sokoban-board');
  await expect(board.getByRole('img')).toHaveCount(400);
  await capture(page, info, 'dense-maximum-board');
  await measureSokoban(page, info, 4, 0);
  await capture(page, info, 'dense-maximum-board-after-movement');
  await accessibility(page, info);
});
