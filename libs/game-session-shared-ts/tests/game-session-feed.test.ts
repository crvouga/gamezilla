import { expect, test } from 'bun:test';
import {
  GameSessionProgressed,
  GameSessionsChanged,
} from '@libs/game-session-shared-ts/game-session-commands';
import { gameSessionFeedProjector } from '@libs/game-session-shared-ts/game-session-feed';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { createSpaceFeed } from '@libs/spaces-shared-ts/space-feed';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

function session(over: Partial<GameSession> = {}): GameSession {
  return {
    ...newGameSession({ id: 'g1', creator: 'alice', position: 'start' }),
    ...over,
  };
}

function changed(current: GameSession | null, actor = 'alice'): LogEntry {
  return {
    seq: 0,
    actor: { id: actor, clientId: 'c' },
    event: GameSessionsChanged({
      games: { current, history: [] },
      commandId: 'c',
      reason: '',
    }),
  };
}

function progressed(
  game: GameSession,
  base: number,
  moves: readonly { uci: string; san: string }[]
): LogEntry {
  return {
    seq: 0,
    actor: { id: 'bob', clientId: 'c' },
    event: GameSessionProgressed({
      game: { ...game, moves: [] },
      base,
      moves: [...moves],
      commandId: 'c',
      reason: '',
    }),
  };
}

function feedOf(...entries: readonly LogEntry[]) {
  const numbered = entries.map((entry, index) => ({
    ...entry,
    seq: index + 1,
  }));
  return createSpaceFeed([gameSessionFeedProjector])(numbered).map(
    (item) => item.event
  );
}

const playing = session({
  status: 'active',
  black: { kind: 'person', person: 'bob' },
  ready: ['white', 'black'],
  turn: 'white',
});

test('a new game is told as made by its creator, against a bot or open', () => {
  expect(feedOf(changed(session()))).toEqual([
    { kind: 'game-created', personId: 'alice', bot: false },
  ]);
  expect(
    feedOf(
      changed(
        newGameSession({
          id: 'g2',
          creator: 'alice',
          position: 'start',
          mode: 'vs-bot',
        })
      )
    )
  ).toEqual([{ kind: 'game-created', personId: 'alice', bot: true }]);
});

test('someone invited, someone sitting down and someone ready are told while setting up', () => {
  const invited = session({ black: { kind: 'invitation', person: 'bob' } });
  const seated = session({ black: { kind: 'person', person: 'bob' } });
  const ready = session({
    black: { kind: 'person', person: 'bob' },
    ready: ['black'],
  });
  expect(
    feedOf(
      changed(session()),
      changed(invited),
      changed(seated),
      changed(ready)
    )
  ).toEqual([
    { kind: 'game-created', personId: 'alice', bot: false },
    { kind: 'game-invited', personId: 'bob', byId: 'alice' },
    { kind: 'game-seated', personId: 'bob' },
    { kind: 'game-ready', personId: 'bob', ready: true },
  ]);
});

test('the start, each move and the end are told, a move credited to whose turn it was', () => {
  const afterMove = { ...playing, turn: 'black' as const };
  const checkmate = {
    ...afterMove,
    status: 'completed' as const,
    outcome: 'white wins by checkmate',
  };
  expect(
    feedOf(
      changed(session({ black: { kind: 'person', person: 'bob' } })),
      changed(playing),
      progressed(afterMove, 0, [{ uci: 'e2e4', san: 'e4' }]),
      changed({
        ...checkmate,
        moves: [{ uci: 'e2e4', san: 'e4' }],
      })
    )
  ).toEqual([
    { kind: 'game-created', personId: 'alice', bot: false },
    { kind: 'game-started' },
    { kind: 'game-move', personId: 'alice', move: 'e4', moves: 1 },
    {
      kind: 'game-ended',
      draw: false,
      winnerIds: ['alice'],
      reason: 'checkmate',
    },
  ]);
});

test('a draw and a cancelled game are told as such', () => {
  const drawn = { ...playing, status: 'completed' as const, outcome: 'draw' };
  const cancelled = {
    ...playing,
    status: 'cancelled' as const,
    outcome: 'cancelled',
  };
  expect(feedOf(changed(playing), changed(drawn)).slice(-1)).toEqual([
    { kind: 'game-ended', draw: true, winnerIds: [], reason: '' },
  ]);
  expect(feedOf(changed(playing), changed(cancelled)).slice(-1)).toEqual([
    { kind: 'game-cancelled' },
  ]);
});

test('an offered draw is told once with who offered it', () => {
  const offered = { ...playing, drawOfferedBy: 'bob' };
  expect(
    feedOf(changed(playing), changed(offered), changed(offered)).slice(2)
  ).toEqual([{ kind: 'game-draw-offered', personId: 'bob' }]);
});

test('a log with no game sessions tells nothing of games', () => {
  expect(feedOf()).toEqual([]);
});
