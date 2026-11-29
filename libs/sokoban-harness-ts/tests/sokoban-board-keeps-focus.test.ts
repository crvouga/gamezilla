import { expect, test } from 'bun:test';
import {
  moveSokobanWorker,
  playOwnSokobanBoard,
  shownPlay,
} from '@libs/sokoban-harness-ts/sokoban-play';
import { playView } from '@libs/sokoban-harness-ts/sokoban-screen';
import { sokobanSystem } from '@libs/sokoban-harness-ts/sokoban-system';

// regression: puzzle-board-loses-focus-after-saved-move — each saved move
// took the game's player off the screen for a moment (the attempt named its
// new position before that position was read), so the board a person had
// focused was a new one, without focus, and the next arrow key did nothing.
test('the board keeps keyboard focus after a saved move, so the next key steers', async () => {
  await using run = await sokobanSystem.run({ seed: '5c1f0b7a9d3e2f46' });
  await run.apply(playOwnSokobanBoard, 'alice:phone', [
    ['', 'A', 'B', 'C', 'D', 'E'],
    ['1', 'worker', 'floor', 'floor', 'crate', 'goal'],
  ]);
  const shownBoard = () =>
    run.read((s) => playView(s, 'alice:phone').getByTestId('sokoban-board'));
  const board = await shownBoard();
  board.focus();
  expect(document.activeElement === board).toBe(true);
  for (const moves of [1, 2]) {
    await run.apply(moveSokobanWorker, 'alice:phone', 'right');
    expect((await shownBoard()) === board).toBe(true);
    expect(document.activeElement === board).toBe(true);
    expect(await run.read((s) => shownPlay(s, 'alice:phone').moves)).toBe(
      moves
    );
  }
});
