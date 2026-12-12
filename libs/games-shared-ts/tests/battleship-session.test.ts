import { expect, test } from 'bun:test';

import { battleshipGameShared } from '@libs/battleship-shared-ts/battleship-game';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import {
  resolveBattleshipShot,
  battleshipRules as rules,
} from '@libs/battleship-shared-ts/battleship-rules';
import { rematchGameSession } from '@libs/game-session-shared-ts/game-session-configuration';
import { configuredGameSession } from '@libs/game-session-shared-ts/game-session-options';
import { playGameSessionMove } from '@libs/game-session-shared-ts/game-session-play';
import {
  assertGameSessionPosition,
  gameSessionPositionAt,
} from '@libs/game-session-shared-ts/game-session-position';
import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

const fleets = {
  white:
    'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h',
  black:
    'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@f8h;destroyer@f10h',
};
const combo = encodeBattleshipPosition([], 'combo');
const catalog = createTurnGames([battleshipGameShared.registration]);
test('two seated players retain configured rules, turns and public replay across serialization and rematch', () => {
  let game = newGameSession({
    id: 'rounds',
    creator: 'alice',
    position: rules.initial(),
  });
  game.black = { kind: 'person', person: 'bob' };
  for (const choice of ['powers-on', 'streak']) {
    game = configuredGameSession(
      game,
      { operation: 'rules', choice, gameId: game.id, revision: game.revision },
      'alice',
      catalog
    ).game;
  }
  game.status = 'active';
  game.startedAt = 1;
  game.turnStartedAt = 1;
  const positions = [game.fen];
  expect(game.fen).toBe(combo);
  expect(gameSessionPositionAt(game, 0, catalog)).toBe(combo);
  for (const proposal of ['row/g2', 'j9', 'row/b1', 'i10', 'pulse/g6']) {
    const action = resolveBattleshipShot(game.fen, proposal, fleets);
    if (!action) throw new Error(proposal);
    const next = playGameSessionMove(game, action, 10, catalog);
    if (!next) throw new Error(action);
    game = next;
    positions.push(game.fen);
  }
  expect(game.turn).toBe('white');
  expect(JSON.stringify(game)).not.toContain('fleet:');
  expect(game.moves[0]?.uci).toBe('combo/row/g2:hit+f2:hit+h2:hit');
  const fresh = createTurnGames([
    { ...battleshipGameShared.registration, rules: { ...rules } },
  ]);
  const loaded = structuredClone(game);
  assertGameSessionPosition(loaded, fresh);
  for (const [ply, position] of positions.entries())
    expect(gameSessionPositionAt(loaded, ply, fresh)).toBe(position);
  expect(() =>
    assertGameSessionPosition({ ...loaded, moves: [] }, fresh)
  ).toThrow();
  expect(rematchGameSession(game, 'next', ['alice', 'bob'], catalog).fen).toBe(
    combo
  );
});
