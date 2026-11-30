import { expect, test } from 'bun:test';
import { followAxis } from '@libs/sokoban-client-ts/sokoban-board-view';

// regression: sokoban-close-view-slides-every-move
test('the close view stays put while the worker is inside it and recentres near an edge', () => {
  const first = followAxis(undefined, 6, 20, 7);
  expect(first).toBe(4);
  expect(followAxis(first, 6, 20, 6)).toBe(4);
  expect(followAxis(first, 6, 20, 8)).toBe(4);
  expect(followAxis(first, 6, 20, 9)).toBe(6);
  expect(followAxis(first, 6, 20, 4)).toBe(1);
  expect(followAxis(0, 6, 20, 0)).toBe(0);
  expect(followAxis(14, 6, 20, 19)).toBe(14);
});
