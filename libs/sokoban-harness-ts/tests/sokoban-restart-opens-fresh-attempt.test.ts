import { expect, test } from 'bun:test';
import {
  moveSokobanWorker,
  playOwnSokobanBoard,
  restartSokobanPuzzle,
  shownPlay,
} from '@libs/sokoban-harness-ts/sokoban-play';
import { playView } from '@libs/sokoban-harness-ts/sokoban-screen';
import { sokobanSystem } from '@libs/sokoban-harness-ts/sokoban-system';

// regression: puzzle-restart-leaves-earlier-attempt-on-board — Restart saved
// a new attempt and said so, but dismissing that left the earlier attempt on
// the board, its moves still shown; the fresh attempt waited behind a button
// that had quietly taken Restart's place.
test('dismissing a saved restart puts the fresh attempt on the board, at its start', async () => {
  await using run = await sokobanSystem.run({ seed: '9b4e1d7c2a6f3058' });
  await run.apply(playOwnSokobanBoard, 'alice:phone', [
    ['', 'A', 'B', 'C', 'D', 'E'],
    ['1', 'worker', 'floor', 'floor', 'crate', 'goal'],
  ]);
  const shownAttempt = () =>
    run.read((s) =>
      playView(s, 'alice:phone')
        .getByTestId('content-attempt')
        .getAttribute('data-attemptid')
    );
  const shownMoves = () => run.read((s) => shownPlay(s, 'alice:phone').moves);
  const shownBoard = () =>
    run.read((s) => playView(s, 'alice:phone').getByTestId('sokoban-board'));
  await run.apply(moveSokobanWorker, 'alice:phone', 'right');
  expect(await shownMoves()).toBe(1);
  const earlier = await shownAttempt();
  const earlierBoard = await shownBoard();
  await run.apply(restartSokobanPuzzle, 'alice:phone');
  expect(await shownAttempt()).not.toBe(earlier);
  expect(await shownMoves()).toBe(0);
  // A board of its own: nothing of the earlier one's view (its zoom) remains.
  expect((await shownBoard()) === earlierBoard).toBe(false);
});
