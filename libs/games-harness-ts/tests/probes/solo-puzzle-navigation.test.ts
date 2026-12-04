import { expect, test } from 'bun:test';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import { solveKnownPuzzle } from '@libs/game-session-harness-ts/puzzle-moves';
import { writeKnownPuzzlePool } from '@libs/game-session-harness-ts/puzzle-pool';
import { readPuzzleProbe } from '@libs/game-session-harness-ts/puzzle-probe';
import {
  choosePuzzleLineMove,
  leavePuzzleForGameChoices,
  openGamePuzzles,
} from '@libs/game-session-harness-ts/puzzle-screen';
import {
  attemptGoBackToGameChoice,
  readSpaceView,
} from '@libs/game-session-harness-ts/space-game-choice';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { SOLO_COUNT_GAME } from './solo-count-game';

const SYSTEM = gameSystem('solo-navigation', [SOLO_COUNT_GAME], {
  knownPuzzles: true,
});

// regression: solver-only-line-selection-negative-ply
test('selecting zero on the shared solo line reaches the supplied position', async () => {
  await using s = await openGameHarness(SYSTEM);
  const id = SOLO_COUNT_GAME.shared.id;
  await s.apply(writeKnownPuzzlePool, id, [{ id: 'solo-count/two-twos' }]);
  await s.apply(createSpace, 'alice');
  await s.apply(openGamePuzzles, 'alice', id);
  await s.apply(choosePuzzleLineMove, 'alice', 0);
  expect((await s.read(readPuzzleProbe, 'alice'))?.solveIdx).toBe(0);
  await s.apply(solveKnownPuzzle, 'alice', id);
  await s.apply(choosePuzzleLineMove, 'alice', 0);
  const probe = await s.read(readPuzzleProbe, 'alice');
  expect(probe?.solveIdx).toBe(0);
  expect(probe?.status).toBe('solved');
}, 120_000);

// regression: puzzle-only-menu-requires-game-session
test('the shared space view recognizes puzzle-only choices and returns to the game list', async () => {
  await using s = await openGameHarness(SYSTEM);
  const id = SOLO_COUNT_GAME.shared.id;
  await s.apply(createSpace, 'alice');
  await s.apply(openGamePuzzles, 'alice', id);
  await s.apply(leavePuzzleForGameChoices, 'alice');
  expect(await s.read(readSpaceView, 'alice', id)).toBe('game');
  await s.apply(attemptGoBackToGameChoice, 'alice', id);
  expect(await s.read(readSpaceView, 'alice', id)).toBe('choice');
}, 120_000);
