import { expect, test } from 'bun:test';
import {
  gameHistoryStatistics,
  openGameHistory,
} from '@libs/game-session-harness-ts/game-history-actions';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { openConformanceHarness } from '../../conformance-world';
import { forEveryTurnGame } from '../game-suite';

forEveryTurnGame(
  import.meta.path,
  (game) => {
    test('a finished game of more than two people counts its result once for each of them', async () => {
      await using s = await openConformanceHarness();
      await s.apply(establishGameSession, game.shared.id, {
        history: game.fixtures.firstSideVictory,
      });
      await s.apply(openGameHistory, 'alice');
      const winner = await s.read(gameHistoryStatistics, 'alice');
      expect([winner.wins, winner.losses, winner.draws]).toEqual([1, 0, 0]);
      await s.apply(openGameHistory, 'bob');
      const other = await s.read(gameHistoryStatistics, 'bob');
      expect([other.wins, other.losses, other.draws]).toEqual([0, 1, 0]);
    }, 60_000);
  },
  ['vs-human', 'more than two seats']
);
