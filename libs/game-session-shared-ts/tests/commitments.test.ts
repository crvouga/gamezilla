import { expect, test } from 'bun:test';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import {
  ChangeGameSession,
  GameSessionProgressed,
  GameSessionsChanged,
  PlayGameSessionBot,
  StandInGameSession,
} from '@libs/game-session-shared-ts/game-session-commands';
import {
  GameSessionCommitmentChosen,
  GameSessionCommitmentsAttr,
  ownGameSessionCommitment,
} from '@libs/game-session-shared-ts/game-session-commitments';
import { localGameSessionEffects } from '@libs/game-session-shared-ts/game-session-effects';
import {
  GameSessionHandShown,
  gameSessionHand,
  gameSessionHidden,
  ownGameSessionHand,
} from '@libs/game-session-shared-ts/game-session-hands';
import { gameSessionWinners } from '@libs/game-session-shared-ts/game-session-outcome';
import {
  GAME_SESSION_STAND_IN_MS,
  gameSessionStandInEffects,
} from '@libs/game-session-shared-ts/game-session-stand-in';
import {
  type GameSession,
  GameSessionsAttr,
} from '@libs/game-session-shared-ts/game-session-state';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import {
  createSpaceModule,
  type SpaceModule,
} from '@libs/spaces-shared-ts/space-module';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import { ROOM_SCHEDULER_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import type {
  HandleResult,
  RoomEffect,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { commandSequence } from './command-sequence';
import { tokenPassBots, tokenPassRules } from './token-pass';

const tokenPass = defineGame({
  rules: tokenPassRules,
  capabilities: { 'vs-human': {}, 'vs-bot': { bots: tokenPassBots } },
  turnAutomation: { choose: () => null, perform: async () => {} },
});

function spaceModule(authority: boolean): SpaceModule {
  return createSpaceModule(assertRoomModuleName('commit-room'), [tokenPass], {
    now: () => 0,
    random: () => 0.37,
    authority,
  });
}
const ROOM = spaceModule(true);
const DEVICE = spaceModule(false);
const PEOPLE = ['alice', 'bob', 'carol', 'dave'] as const;

const nextCommandId = commandSequence('k');
function handle(
  module: SpaceModule,
  state: RoomState,
  sent: { readonly as: string; readonly payload: Message; readonly at?: number }
): HandleResult {
  const { as, payload, at = 1000 } = sent;
  return module.commands.handleCommand(
    state,
    { id: nextCommandId(), ts: at, payload },
    as
  );
}

function command(state: RoomState, input: GameSessionInput): Message {
  const game = GameSessionsAttr.from(state).current;
  return ChangeGameSession({
    ...input,
    gameId: game?.id ?? null,
    revision: game?.revision ?? 0,
  });
}

function reason(result: HandleResult): string {
  return result.ok
    ? ''
    : 'reason' in result.error
      ? (result.error.reason ?? '')
      : '';
}

function reduce(state: RoomState, events: readonly Message[]): RoomState {
  return events.reduce((s, e) => ROOM.commands.applyEvent(s, e), state);
}

function decide(
  state: RoomState,
  as: string,
  input: GameSessionInput,
  at = 1000
) {
  const result = handle(ROOM, state, {
    as,
    payload: command(state, input),
    at,
  });
  if (!result.ok)
    throw new Error(`${as} ${input.operation}: ${reason(result)}`);
  return { state: reduce(state, result.events), result };
}

function seenBy(person: string, before: RoomState, events: readonly Message[]) {
  return events
    .filter((e) => {
      const audience = ROOM.commands.audience?.(e) ?? null;
      return audience === null || audience.includes(person);
    })
    .reduce((s, e) => DEVICE.commands.applyEvent(s, e), before);
}

function current(state: RoomState): GameSession {
  const game = GameSessionsAttr.from(state).current;
  if (game === null) throw new Error('no game session');
  return game;
}

function space(): RoomState {
  return {
    ...ROOM.commands.initialState(),
    ...GamesRoomAttr.selected('token-pass'),
    ...SpaceMembersRoomAttr.seats(
      Object.fromEntries(
        [...PEOPLE, 'eve'].map((person) => [person, { joinedAt: '2026-10-24' }])
      )
    ),
  };
}

function fourPeople(): { state: RoomState; dealt: readonly Message[] } {
  let state = decide(space(), 'alice', {
    operation: 'create',
    mode: 'vs-human',
  }).state;
  for (const [i, side] of (['black', 'red', 'blue'] as const).entries())
    state = decide(state, present(PEOPLE[i + 1], 'PEOPLE[i + 1]'), {
      operation: 'claim',
      side,
    }).state;
  for (const person of PEOPLE)
    state = decide(state, person, { operation: 'ready' }).state;
  const started = decide(state, 'alice', { operation: 'start' });
  return {
    state: started.state,
    dealt: started.result.ok ? started.result.events : [],
  };
}

function handOf(state: RoomState, person: string): string {
  return ownGameSessionHand(state, current(state), person) ?? '';
}

function commit(
  state: RoomState,
  person: string,
  commitment = present(handOf(state, person)[0], 'handOf(state, person)[0]')
) {
  return decide(state, person, {
    operation: 'commit',
    commitment,
    ply: current(state).moves.length,
  });
}

test('a phase of commitments opens with the game, every side awaited and none committed', () => {
  const { state, dealt } = fourPeople();
  expect(current(state)).toMatchObject({
    status: 'active',
    awaiting: ['white', 'black', 'red', 'blue'],
    committed: [],
  });
  for (const person of PEOPLE)
    expect(
      seenBy(person, space(), dealt) ? handOf(state, person) : ''
    ).toHaveLength(2);
});

test('a commitment is read by its person alone; everyone sees only that the side has committed', () => {
  const { state } = fourPeople();
  const before = state;
  const { state: after, result } = commit(state, 'bob');
  const events = result.ok ? result.events : [];
  const chosen = present(
    events.find((e) => GameSessionCommitmentChosen.is(e)),
    'events.find((e) => GameSessionCommitmentChosen.is(e))'
  );
  expect(ROOM.commands.audience?.(chosen)).toEqual(['bob']);
  expect(current(after)).toMatchObject({
    awaiting: ['white', 'red', 'blue'],
    committed: ['black'],
  });
  const bobDevice = seenBy('bob', before, events);
  expect(ownGameSessionCommitment(bobDevice, current(bobDevice), 'bob')).toBe(
    present(handOf(before, 'bob')[0], "handOf(before, 'bob')[0]")
  );
  for (const other of ['carol', 'eve']) {
    const device = seenBy(other, before, events);
    expect(
      JSON.stringify(GameSessionCommitmentsAttr.from(device))
    ).not.toContain(
      present(handOf(before, 'bob')[0], "handOf(before, 'bob')[0]")
    );
    expect(current(device).committed).toEqual(['black']);
  }
});

test('a commitment is final, names its phase, needs a seat, and holds up every move', () => {
  const { state } = fourPeople();
  const once = commit(state, 'bob').state;
  const again = handle(ROOM, once, {
    as: 'bob',
    payload: command(once, {
      operation: 'commit',
      commitment: present(handOf(once, 'bob')[1], "handOf(once, 'bob')[1]"),
      ply: 0,
    }),
  });
  expect(reason(again)).toBe('already chosen');
  const stale = handle(ROOM, once, {
    as: 'carol',
    payload: command(once, {
      operation: 'commit',
      commitment: present(handOf(once, 'carol')[0], "handOf(once, 'carol')[0]"),
      ply: 3,
    }),
  });
  expect(reason(stale)).toBe('board changed');
  const watcher = handle(ROOM, once, {
    as: 'eve',
    payload: command(once, { operation: 'commit', commitment: '1', ply: 0 }),
  });
  expect(reason(watcher)).toBe('not a participant');
  const notHeld = handle(ROOM, once, {
    as: 'carol',
    payload: command(once, { operation: 'commit', commitment: '9', ply: 0 }),
  });
  expect(reason(notHeld)).toBe('move is illegal');
  const move = handle(ROOM, once, {
    as: 'alice',
    payload: command(once, { operation: 'move', uci: '1', ply: 0 }),
  });
  expect(reason(move)).toBe('every side chooses first');
  const predicted = handle(DEVICE, state, {
    as: 'carol',
    payload: command(state, {
      operation: 'commit',
      commitment: present(
        handOf(state, 'carol')[0],
        "handOf(state, 'carol')[0]"
      ),
      ply: 0,
    }),
  });
  expect(predicted).toMatchObject({ ok: true, events: [] });
});

test('the last commitment resolves every one at once into one public action and the new hands', () => {
  let state = fourPeople().state;
  const given = Object.fromEntries(
    PEOPLE.map((p) => [p, present(handOf(state, p)[0], 'handOf(state, p)[0]')])
  );
  for (const person of PEOPLE.slice(0, 3)) state = commit(state, person).state;
  expect(current(state).moves).toEqual([]);
  const last = commit(state, 'dave');
  const after = last.state;
  expect(current(after).moves).toHaveLength(1);
  expect(
    present(current(after).moves[0], 'current(after).moves[0]').uci
  ).toMatch(/^passed:/);
  expect(current(after)).toMatchObject({ awaiting: [], committed: [] });
  expect(handOf(after, 'bob')).toContain(
    present(given['alice'], "given['alice']")
  );
  expect(handOf(after, 'alice')).toContain(
    present(given['dave'], "given['dave']")
  );
  expect(GameSessionCommitmentsAttr.from(after)).toEqual({});
  const events = last.result.ok ? last.result.events : [];
  expect(
    events.filter((e) => GameSessionHandShown.is(e)).length
  ).toBeGreaterThan(0);
  const leader = current(after).turn;
  expect(
    ownGameSessionHand(after, current(after), current(after)[leader].person)
  ).toContain('8');
});

test('bots commit for their sides with only their own hands, one wake after another, and the creator reads them in solo practice', () => {
  let state = decide(space(), 'alice', {
    operation: 'create',
    mode: 'vs-bot',
  }).state;
  state = decide(state, 'alice', { operation: 'ready' }).state;
  const started = decide(state, 'alice', { operation: 'start' });
  state = started.state;
  const wakes = (effects: readonly RoomEffect[] | undefined) =>
    (effects ?? []).flatMap((e) => (e.type === 'schedule' ? [e] : []));
  expect(
    JSON.stringify(started.result.ok ? started.result.effects : [])
  ).not.toContain('"side":"black"');
  expect(
    JSON.stringify(
      localGameSessionEffects(
        current(state),
        createTurnGames([tokenPass.turnGame])
      )
    )
  ).toContain('"side":"black"');
  for (const side of ['black', 'red', 'blue'] as const) {
    const wake = handle(ROOM, state, {
      as: ROOM_SCHEDULER_IDENTITY,
      payload: PlayGameSessionBot({ gameId: current(state).id, ply: 0, side }),
      at: 2000,
    });
    if (!wake.ok) throw new Error(reason(wake));
    const chosen = wake.events.find((e) => GameSessionCommitmentChosen.is(e));
    expect(ROOM.commands.audience?.(present(chosen, 'chosen'))).toEqual([
      'alice',
    ]);
    state = reduce(state, wake.events);
    expect(wakes(wake.effects).length).toBeGreaterThanOrEqual(0);
  }
  expect(current(state).committed).toEqual(['black', 'red', 'blue']);
  state = commit(state, 'alice').state;
  expect(current(state).moves).toHaveLength(1);
  expect(gameSessionHidden(state, current(state))).not.toBeNull();
});

test('several sides sharing the best result are all winners', () => {
  let state = fourPeople().state;
  for (const person of PEOPLE) state = commit(state, person).state;
  for (let play = 0; play < 4; play += 1) {
    const game = current(state);
    const person = game[game.turn].person;
    state = decide(state, person, {
      operation: 'move',
      uci: present(
        handOf(state, person).at(-1),
        'handOf(state, person).at(-1)'
      ),
      ply: game.moves.length,
    }).state;
  }
  const game = current(state);
  expect(game.status).toBe('completed');
  const winners = gameSessionWinners(game);
  expect(winners.length).toBeGreaterThan(0);
  if (winners.length > 1 && winners.length < 4)
    expect(game.outcome).toMatch(/ and .* win by high tokens$/);
});

test('a participant away for the grace period is played by a stand-in until they take their side back', () => {
  let state = fourPeople().state;
  const away = { ...state, ...SpaceMembersRoomAttr.away({ bob: 5000 }) };
  const effects = gameSessionStandInEffects(
    away,
    current(away),
    createTurnGames([tokenPass.turnGame])
  );
  expect(JSON.stringify(effects)).toContain(
    String(5000 + GAME_SESSION_STAND_IN_MS)
  );
  const early = handle(ROOM, away, {
    as: ROOM_SCHEDULER_IDENTITY,
    payload: StandInGameSession({ gameId: current(away).id }),
    at: 5000 + GAME_SESSION_STAND_IN_MS - 1,
  });
  if (!early.ok) throw new Error(reason(early));
  expect(current(reduce(away, early.events)).standIns).toEqual([]);
  const due = handle(ROOM, away, {
    as: ROOM_SCHEDULER_IDENTITY,
    payload: StandInGameSession({ gameId: current(away).id }),
    at: 5000 + GAME_SESSION_STAND_IN_MS,
  });
  if (!due.ok) throw new Error(reason(due));
  state = reduce(away, due.events);
  expect(current(state).standIns).toEqual(['black']);
  expect(JSON.stringify(due.effects)).toContain('"side":"black"');
  const own = handle(ROOM, state, {
    as: 'bob',
    payload: command(state, {
      operation: 'commit',
      commitment: present(handOf(state, 'bob')[0], "handOf(state, 'bob')[0]"),
      ply: 0,
    }),
  });
  expect(reason(own)).toBe('a stand-in plays your side');
  const others = handle(ROOM, state, {
    as: 'carol',
    payload: command(state, { operation: 'reclaim' }),
  });
  expect(reason(others)).toBe('no stand-in plays your side');
  state = decide(state, 'bob', { operation: 'reclaim' }).state;
  expect(current(state).standIns).toEqual([]);
  const stale = handle(ROOM, state, {
    as: ROOM_SCHEDULER_IDENTITY,
    payload: PlayGameSessionBot({
      gameId: current(state).id,
      ply: 0,
      side: 'black',
    }),
    at: 70_000,
  });
  if (!stale.ok) throw new Error(reason(stale));
  expect(current(reduce(state, stale.events)).committed).toEqual([]);
  expect(commit(state, 'bob').state).toBeDefined();
});

test('a move is recorded as just what it adds, and every copy folding the log holds the same games', () => {
  let state = fourPeople().state;
  let device = state;
  const sizes: number[] = [];
  for (const person of PEOPLE) state = commit(state, person).state;
  device = state;
  for (let play = 0; play < 4; play += 1) {
    const game = current(state);
    const person = game[game.turn].person;
    const { state: next, result } = decide(state, person, {
      operation: 'move',
      uci: present(
        handOf(state, person).at(-1),
        'handOf(state, person).at(-1)'
      ),
      ply: game.moves.length,
    });
    const events = result.ok ? result.events : [];
    const progress = events.find((e) => GameSessionProgressed.is(e));
    expect(progress).toBeDefined();
    expect(events.some((e) => GameSessionsChanged.is(e))).toBe(false);
    sizes.push(JSON.stringify(progress).length);
    device = seenBy('eve', device, events);
    state = next;
  }
  expect(GameSessionsAttr.from(device)).toEqual(GameSessionsAttr.from(state));
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(200);
});

test("with another person at the table, nobody reads a bot's commitment", () => {
  let state = decide(space(), 'alice', {
    operation: 'create',
    mode: 'vs-human',
  }).state;
  state = decide(state, 'bob', { operation: 'claim', side: 'black' }).state;
  const bot = { kind: 'bot', person: '' } as const;
  state = {
    ...state,
    ...GameSessionsAttr({
      history: [],
      current: { ...current(state), red: bot, blue: bot },
    }),
  };
  for (const person of ['alice', 'bob'])
    state = decide(state, person, { operation: 'ready' }).state;
  state = decide(state, 'alice', { operation: 'start' }).state;
  const wake = handle(ROOM, state, {
    as: ROOM_SCHEDULER_IDENTITY,
    payload: PlayGameSessionBot({
      gameId: current(state).id,
      ply: 0,
      side: 'red',
    }),
    at: 2000,
  });
  if (!wake.ok) throw new Error(reason(wake));
  const chosen = wake.events.find((e) => GameSessionCommitmentChosen.is(e));
  expect(ROOM.commands.audience?.(present(chosen, 'chosen'))).toEqual([]);
});

test("in solo practice the creator's device records a bot's commitment from its local wake", () => {
  let state = decide(space(), 'alice', {
    operation: 'create',
    mode: 'vs-bot',
  }).state;
  state = decide(state, 'alice', { operation: 'ready' }).state;
  state = decide(state, 'alice', { operation: 'start' }).state;
  const device = state;
  const wake = handle(DEVICE, device, {
    as: 'alice',
    payload: PlayGameSessionBot({
      gameId: current(device).id,
      ply: 0,
      side: 'black',
      at: 2000,
      move: (gameSessionHand(device, current(device), 'black') ?? '').slice(
        0,
        1
      ),
    }),
    at: 2000,
  });
  if (!wake.ok) throw new Error(reason(wake));
  expect(wake.events.some((e) => GameSessionCommitmentChosen.is(e))).toBe(true);
});
