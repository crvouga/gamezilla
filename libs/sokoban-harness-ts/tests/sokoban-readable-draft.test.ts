import { expect, test } from 'bun:test';
import { sokobanGameClient } from '@libs/sokoban-client-ts/sokoban-game-client';
import { initialSokobanDefinition } from '@libs/sokoban-shared-ts/sokoban-board-edits';

const authoring = sokobanGameClient.puzzleContent.authoring;
/** A board that reads but has no worker. */
const NO_WORKER = JSON.stringify({
  format: 1,
  rows: ['######', '#    #', '# $..#', '#    #', '######'],
});

// regression: sokoban-unreadable-draft-offers-playtest
test('an unreadable Sokoban draft is not offered for playtest', () => {
  expect(authoring?.readable).toBeDefined();
  expect(authoring?.readable?.(initialSokobanDefinition())).toBe(true);
  expect(authoring?.readable?.('not a board')).toBe(false);
  expect(authoring?.readable?.(JSON.stringify({ format: 1, rows: [] }))).toBe(
    false
  );
  // regression: sokoban-unplayable-draft-offers-playtest
  // A board that reads but still needs a worker cannot be playtested either.
  expect(authoring?.playable?.(NO_WORKER)).toBe(false);
  expect(authoring?.playable?.(initialSokobanDefinition())).toBe(true);
});

// regression: sokoban-incomplete-board-preview-locked
test('a Sokoban board that reads but cannot be played yet still previews', () => {
  expect(authoring?.readable?.(NO_WORKER)).toBe(true);
});
