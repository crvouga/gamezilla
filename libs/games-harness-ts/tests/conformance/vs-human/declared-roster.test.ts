import { expect, test } from 'bun:test';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  scriptedRandom,
  splitCommittedProposal,
} from '@libs/game-session-harness-ts/played-rules';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { ChangeGameSession } from '@libs/game-session-shared-ts/game-session-commands';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { present } from '../../present-value';
import { forEveryTurnGame } from '../game-suite';

const PEOPLE = ['alice', 'bob', 'carol', 'dave'] as const;

type RosterSend = (actor: string, input: GameSessionInput) => boolean;

function rosterModule(game: TurnHarnessGame) {
  const sides = gameSides(game.shared.turnGame.rules);
  const module = createSpaceModule(
    assertRoomModuleName('roster-contract'),
    [game.shared],
    {
      now: () => 0,
      random:
        game.fixtures.knownDeal === undefined
          ? () => 0
          : scriptedRandom(game.fixtures.knownDeal.draws),
      authority: true,
    }
  );
  return { sides, module };
}

function startRoster(
  game: TurnHarnessGame,
  send: RosterSend,
  sides: ReturnType<typeof gameSides>
): void {
  expect(send('alice', { operation: 'create', mode: 'vs-human' })).toBe(true);
  for (const [index, side] of sides.entries())
    if (index > 0)
      expect(
        send(present(PEOPLE[index], 'PEOPLE[index]'), {
          operation: 'claim',
          side,
        })
      ).toBe(true);
  for (const [index, side] of sides.entries()) {
    const setup = game.fixtures.setups?.[side];
    expect(
      send(present(PEOPLE[index], 'PEOPLE[index]'), {
        operation: 'ready',
        ...(setup === undefined ? {} : { setup }),
      })
    ).toBe(true);
  }
  expect(send('alice', { operation: 'start' })).toBe(true);
}

function session(game: TurnHarnessGame) {
  const { sides, module } = rosterModule(game);
  let state = {
    ...module.commands.initialState(),
    ...GamesRoomAttr.selected(game.shared.id),
    ...SpaceMembersRoomAttr.seats(
      Object.fromEntries(
        PEOPLE.map((person) => [person, { joinedAt: '2026-10-23' }])
      )
    ),
  };
  let sequence = 0;
  const currentOrNone = () => GameSessionsAttr.from(state).current;
  const current = () =>
    present(currentOrNone(), 'GameSessionsAttr.from(state).current');
  const send: RosterSend = (actor, input) => {
    const latest = currentOrNone();
    const result = module.commands.handleCommand(
      state,
      {
        id: `roster-${sequence++}`,
        ts: 0,
        payload: ChangeGameSession({
          ...input,
          gameId: latest?.id ?? null,
          revision: latest?.revision ?? 0,
        }),
      },
      actor
    );
    if (result.ok)
      state = result.events.reduce(
        (next, event) => module.commands.applyEvent(next, event),
        state
      );
    return result.ok;
  };
  const start = () => startRoster(game, send, sides);
  return { current, send, start, sides };
}

type Room = ReturnType<typeof session>;

function playCommittedPly(
  room: Room,
  ply: number,
  commitments: readonly string[]
): void {
  const awaiting = [...room.current().awaiting];
  expect(awaiting).toHaveLength(commitments.length);
  for (const [index, side] of awaiting.entries()) {
    const person = present(
      PEOPLE[room.sides.indexOf(side)],
      'PEOPLE[room.sides.indexOf(side)]'
    );
    const commitment = present(commitments[index], 'commitments[index]');
    expect(room.send(person, { operation: 'move', uci: commitment, ply })).toBe(
      false
    );
    expect(room.send(person, { operation: 'commit', commitment, ply })).toBe(
      true
    );
    expect(room.send(person, { operation: 'commit', commitment, ply })).toBe(
      false
    );
  }
  expect(room.current().moves).toHaveLength(ply + 1);
}

function playOpenPly(
  room: Room,
  game: TurnHarnessGame,
  ply: number,
  action: string
): void {
  const side = room.current().turn;
  const mover = room.sides.indexOf(side);
  const before = room.current();
  expect(
    room.send(
      present(
        PEOPLE[(mover + 1) % room.sides.length],
        'PEOPLE[(mover + 1) % room.sides.length]'
      ),
      {
        operation: 'move',
        uci: action,
        ply,
      }
    )
  ).toBe(false);
  expect(room.current()).toEqual(before);
  for (const uci of ply === 0
    ? game.fixtures.refusedOpenings
    : ['! invalid action']) {
    expect(
      room.send(present(PEOPLE[mover], 'PEOPLE[mover]'), {
        operation: 'move',
        uci: uci || 'invalid-action',
        ply,
      })
    ).toBe(false);
    expect(room.current()).toEqual(before);
  }
  expect(
    room.send(present(PEOPLE[mover], 'PEOPLE[mover]'), {
      operation: 'move',
      uci: action,
      ply,
    })
  ).toBe(true);
  const accepted = room.current();
  expect(
    room.send(present(PEOPLE[mover], 'PEOPLE[mover]'), {
      operation: 'move',
      uci: action,
      ply,
    })
  ).toBe(false);
  expect(room.current()).toEqual(accepted);
  expect(
    GameSessionsAttr.from(
      GameSessionsAttr({
        current: JSON.parse(JSON.stringify(accepted)),
        history: [],
      })
    ).current
  ).toEqual(accepted);
}

function expectCompleted(room: Room, game: TurnHarnessGame): void {
  expect(room.current().status).toBe('completed');
  expect(room.current().outcome.startsWith('white wins')).toBe(true);
  const finished = room.current();
  expect(
    room.send('alice', {
      operation: 'move',
      uci: present(
        game.fixtures.firstSideVictory[0],
        'game.fixtures.firstSideVictory[0]'
      ),
      ply: finished.moves.length,
    })
  ).toBe(false);
  expect(room.current()).toEqual(finished);
  expect(
    game.shared.turnGame.rules.replay(
      finished.moves.map((move) => move.uci),
      finished.moves.length
    )
  ).toBe(finished.fen);
}

forEveryTurnGame(import.meta.path, (game) => {
  test('every declared seat is enforced by the authority through completion and replay', () => {
    const room = session(game);
    room.start();
    expect(room.current().sides).toEqual([...room.sides]);
    for (const [ply, action] of game.fixtures.firstSideVictory.entries()) {
      const commitments = splitCommittedProposal(action);
      if (commitments !== null) playCommittedPly(room, ply, commitments);
      else playOpenPly(room, game, ply, action);
    }
    expectCompleted(room, game);
  });
});
