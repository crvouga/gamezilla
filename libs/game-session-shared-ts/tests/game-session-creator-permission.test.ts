import { expect, test } from 'bun:test';
import { gameSessionCreatorCan } from '@libs/game-session-shared-ts/game-session-creator-permission';
import {
  gameSessionCancelRefusal,
  gameSessionRefusal,
} from '@libs/game-session-shared-ts/game-session-refusal';
import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';

const ROOM = {
  members: ['alice', 'bob', 'carol'],
  restricted: () => false,
  awaySince: () => null,
  now: 0,
};

function aliceGame(status: GameSession['status']): GameSession {
  return {
    ...newGameSession({ id: 'g1', creator: 'alice', position: 'p:0' }),
    status,
    black: { kind: 'person', person: 'bob' },
  };
}

// regression: game-session-new-host-create
test('a host may create a game session after a game someone else created has finished', () => {
  expect(
    gameSessionRefusal(
      aliceGame('completed'),
      {
        operation: 'create',
        mode: 'vs-human',
        game: 'p',
        gameId: 'g1',
        revision: 0,
      },
      'bob',
      ROOM
    )
  ).toBe('');
});

test('only the creator holds the creator-scoped game session permissions', () => {
  const game = aliceGame('configuring');
  for (const key of [
    PERMISSION.gameSessionConfigure,
    PERMISSION.gameSessionInvite,
    PERMISSION.gameSessionBot,
    PERMISSION.gameSessionStart,
    PERMISSION.gameSessionCancel,
    PERMISSION.gameSessionRunLocal,
  ]) {
    expect(gameSessionCreatorCan(game, 'alice', key)).toBe(true);
    expect(gameSessionCreatorCan(game, 'bob', key)).toBe(false);
  }
  expect(
    gameSessionRefusal(
      game,
      {
        operation: 'clock',
        minutes: 5,
        increment: 0,
        gameId: 'g1',
        revision: 0,
      },
      'bob',
      ROOM
    )
  ).toBe('only the creator');
});

test('someone outside a two-person game cannot call it off before each side has moved', () => {
  const game = aliceGame('active');
  expect(gameSessionCancelRefusal(game, 'carol')).toBe('only the creator');
  expect(gameSessionCancelRefusal(game, 'bob')).toBe('');
  expect(gameSessionCancelRefusal(game, 'alice')).toBe('');
});
