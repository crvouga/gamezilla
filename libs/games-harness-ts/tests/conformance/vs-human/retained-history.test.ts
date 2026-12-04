import { expect, test } from 'bun:test';
import { recordedLine } from '@libs/game-session-harness-ts/played-rules';
import { playGameSessionMove } from '@libs/game-session-shared-ts/game-session-play';
import { gameSessionPositionAt } from '@libs/game-session-shared-ts/game-session-position';
import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';
import {
  createTurnGames,
  gameSides,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { present } from '../../present-value';
import { forEveryTurnGame } from '../game-suite';

forEveryTurnGame(import.meta.path, (game) => {
  // regression: game-session-inconsistent-retained-history
  test('a retained first move cannot be silently paired with an empty action history', () => {
    const rules = createTurnGames([game.shared.turnGame]);
    const [opening, reply] = game.fixtures.firstSideVictory;
    const afterOpening = game.shared.turnGame.rules.replay(
      recordedLine(game, [present(opening, 'opening')]),
      1
    );
    const retained = {
      ...newGameSession({
        id: 'retained-match',
        creator: 'alice',
        position: afterOpening,
        sides: gameSides(game.shared.turnGame.rules),
      }),
      status: 'active' as const,
    };
    const before = JSON.stringify(retained);
    expect(() => gameSessionPositionAt(retained, 0, rules)).toThrow(
      'action history'
    );
    expect(() =>
      playGameSessionMove(retained, present(reply, 'reply'), 1000, rules)
    ).toThrow('action history');
    expect(JSON.stringify(retained)).toBe(before);
  });

  test('a retained action the game refuses is never replayed into a position', () => {
    const rules = createTurnGames([game.shared.turnGame]);
    for (const refused of game.fixtures.refusedOpenings) {
      const retained = {
        ...newGameSession({
          id: 'retained-match',
          creator: 'alice',
          position: game.shared.turnGame.rules.initial(),
          sides: gameSides(game.shared.turnGame.rules),
        }),
        status: 'active' as const,
        turn: 'black' as const,
        moves: [{ uci: refused, san: '1' }],
      };
      const before = JSON.stringify(retained);
      expect(() => gameSessionPositionAt(retained, 1, rules)).toThrow();
      expect(() =>
        playGameSessionMove(
          retained,
          present(
            game.fixtures.firstSideVictory[0],
            'game.fixtures.firstSideVictory[0]'
          ),
          1000,
          rules
        )
      ).toThrow();
      expect(JSON.stringify(retained)).toBe(before);
    }
  });
});
