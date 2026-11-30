import { expect, expectTypeOf, test } from 'bun:test';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import { MISERE_TALLY_GAME } from './misere-tally-game';

test('a board is given the position, never a viewer; rules decide with no actor', () => {
  expectTypeOf<GameBoardProps>().not.toHaveProperty('viewer');
  expectTypeOf<[string, 'black']>().not.toExtend<
    Parameters<GameRules['legal']>
  >();
});

const SYSTEM = gameSystem('misere-tally-private', [MISERE_TALLY_GAME]);

test('both sides and a watcher are shown the one position', async () => {
  await using s = await openGameHarness(SYSTEM);
  await s.apply(establishGameSession, 'misere-tally', {
    watchers: ['carol'],
    moves: ['two'],
  });
  const positions: (string | undefined)[] = [];
  for (const person of ['alice', 'bob', 'carol'])
    positions.push((await s.read(readGameSessionScreen, person))?.position);
  expect(positions).toEqual([
    'misere-tally:2b',
    'misere-tally:2b',
    'misere-tally:2b',
  ]);
}, 120_000);
