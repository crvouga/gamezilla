import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import {
  ChangeGameSession,
  EndGameSessionOnTime,
} from '@libs/game-session-shared-ts/game-session-commands';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import { ROOM_SCHEDULER_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';

const sides = ['white', 'black', 'red', 'blue'] as const;
const rules: GameRules = {
  id: 'four-seat-race',
  sides,
  recognizes: (position) => /^four-seat-race:[0-5]$/.test(position),
  initial: () => 'four-seat-race:0',
  play(position, action) {
    const count = Number(position.split(':')[1]);
    if (count >= 5 || action !== 'advance') return null;
    return {
      position: `four-seat-race:${count + 1}`,
      history: String(count + 1),
      turn: present(
        sides[(count + 1) % sides.length],
        'sides[(count + 1) % sides.length]'
      ),
      label: String(count + 1),
      winner: count === 4 ? 'white' : null,
      reason: count === 4 ? 'finish line' : null,
    };
  },
  replay: (_actions, ply) => `four-seat-race:${ply}`,
  legal: (position) => (position.endsWith(':5') ? [] : ['advance']),
  canWin: () => true,
  moves: () => [],
};

export const PEOPLE = ['alice', 'bob', 'carol', 'dave'] as const;

function fourSeatModule() {
  const definition = defineGame({
    rules,
    capabilities: {
      'vs-human': {},
      'vs-bot': { bots: { difficulties: [], choose: () => 'advance' } },
    },
    turnAutomation: { choose: () => 'advance', perform: async () => {} },
  });
  return createSpaceModule(
    assertRoomModuleName('four-seat-room'),
    [definition],
    { now: () => 0, random: () => 0, authority: true }
  );
}

function fourSeatStartState(module: ReturnType<typeof fourSeatModule>) {
  return {
    ...module.commands.initialState(),
    ...GamesRoomAttr.selected(rules.id),
    ...SpaceMembersRoomAttr.seats(
      Object.fromEntries(
        PEOPLE.map((person) => [person, { joinedAt: '2026-10-23' }])
      )
    ),
  };
}

function fillFourSeats(
  send: (actor: string, input: GameSessionInput) => unknown
): void {
  send('alice', { operation: 'create', mode: 'vs-human' });
  for (const [index, side] of sides.entries()) {
    if (index > 0)
      send(present(PEOPLE[index], 'PEOPLE[index]'), {
        operation: 'claim',
        side,
      });
  }
  for (const person of PEOPLE) send(person, { operation: 'ready' });
}

export function fourSeatRoom() {
  const module = fourSeatModule();
  let state = fourSeatStartState(module);
  let sequence = 0;
  const started = () => GameSessionsAttr.from(state).current;
  const current = () => present(started(), 'the current game session');
  const deliver = (actor: string, payload: Message, at = 0) => {
    const result = module.commands.handleCommand(
      state,
      { id: `four-${sequence++}`, ts: at, payload },
      actor
    );
    if (result.ok)
      state = result.events.reduce(
        (next, event) => module.commands.applyEvent(next, event),
        state
      );
    return result;
  };
  const send = (actor: string, input: GameSessionInput, at = 0) =>
    deliver(
      actor,
      ChangeGameSession({
        ...input,
        gameId: started()?.id ?? null,
        revision: started()?.revision ?? 0,
      }),
      at
    );
  const fill = () => fillFourSeats(send);
  const expire = (at: number) =>
    deliver(
      ROOM_SCHEDULER_IDENTITY,
      EndGameSessionOnTime({
        gameId: current().id,
        side: current().turn,
        ply: current().moves.length,
      }),
      at
    );
  const away = (since: Readonly<Record<string, number>>) => {
    state = { ...state, ...SpaceMembersRoomAttr.away(since) };
  };
  const available = (value: boolean, at: number) => {
    const change =
      module.connections.availabilityChange?.(state, value, at) ?? null;
    if (change === null) return [];
    state = change.events.reduce(
      (next, event) => module.commands.applyEvent(next, event),
      state
    );
    return change.effects ?? [];
  };
  return { current, send, fill, expire, deliver, away, available };
}
