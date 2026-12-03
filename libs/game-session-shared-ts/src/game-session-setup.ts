import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type {
  GameSetups,
  PrivateSetupRules,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';
import { gameSessionEvtNs } from './game-session-commands';
import type {
  GameSession,
  GameSessionSide,
  GameSessions,
} from './game-session-state';
import {
  GAME_SESSION_SIDES,
  gameSessionPersonSide,
} from './game-session-state';

const setupSchema = z.string().min(1).max(512);
const setupChosenSchema = z
  .object({
    gameId: z.string().min(1),
    side: z.enum(GAME_SESSION_SIDES),
    person: z.string(),
    setup: setupSchema,
  })
  .strict();
export type GameSessionSetupChosenPayload = z.infer<typeof setupChosenSchema>;
export const GameSessionSetupChosen = gameSessionEvtNs(
  'setup-chosen',
  (p): p is GameSessionSetupChosenPayload =>
    setupChosenSchema.safeParse(p).success
);

const setupsSchema = z.record(
  z.string(),
  z
    .object({
      white: setupSchema,
      black: setupSchema,
      red: setupSchema,
      blue: setupSchema,
    })
    .partial()
    .strict()
);
type GameSessionSetups = z.infer<typeof setupsSchema>;
const ns = createAttrNamespace(GAME_PLATFORM_NAMESPACE, 'custom');
export const GameSessionSetupsAttr = ns.json(
  'setups',
  (v): GameSessionSetups => (v === undefined ? {} : setupsSchema.parse(v))
);

export function gameSessionSetupAudience(
  event: Message
): readonly string[] | null {
  if (!GameSessionSetupChosen.is(event)) return null;
  return event.payload.person === '' ? [] : [event.payload.person];
}

export function reduceGameSessionSetup(
  state: RoomState,
  event: GameSessionSetupChosenPayload
): RoomState {
  const setups = GameSessionSetupsAttr.from(state);
  return {
    ...state,
    ...GameSessionSetupsAttr({
      ...setups,
      [event.gameId]: { ...setups[event.gameId], [event.side]: event.setup },
    }),
  };
}

export function keptGameSessionSetups(
  state: RoomState,
  games: GameSessions
): RoomState {
  const setups = GameSessionSetupsAttr.from(state);
  const kept = [...games.history, ...(games.current ? [games.current] : [])];
  const next: GameSessionSetups = {};
  for (const game of kept) {
    const setup = setups[game.id];
    if (setup !== undefined) next[game.id] = setup;
  }
  return Object.keys(next).length === Object.keys(setups).length
    ? state
    : { ...state, ...GameSessionSetupsAttr(next) };
}

export function gameSessionSetupRules(
  game: GameSession,
  rules: TurnGames
): PrivateSetupRules | undefined {
  return rules.forPosition(game.fen).setup;
}

export function gameSessionSetups(
  state: RoomState,
  game: GameSession
): GameSetups | null {
  const setup = GameSessionSetupsAttr.from(state)[game.id];
  return setup?.white === undefined || setup.black === undefined
    ? null
    : game.sides.some((side) => setup[side] === undefined)
      ? null
      : {
          white: setup.white,
          black: setup.black,
          ...(setup.red === undefined ? {} : { red: setup.red }),
          ...(setup.blue === undefined ? {} : { blue: setup.blue }),
        };
}

export function gameSessionSetupSides(
  state: RoomState,
  game: GameSession
): readonly GameSessionSide[] {
  const setup = GameSessionSetupsAttr.from(state)[game.id] ?? {};
  return game.sides.filter((side) => setup[side] !== undefined);
}

export function ownGameSessionSetup(
  state: RoomState,
  game: GameSession,
  person: string
): string | null {
  const side = gameSessionPersonSide(game, person);
  if (side === null) return null;
  return GameSessionSetupsAttr.from(state)[game.id]?.[side] ?? null;
}

export function gameSessionSetupChosen(
  game: GameSession,
  side: GameSessionSide,
  setup: string
): Message {
  return GameSessionSetupChosen({
    gameId: game.id,
    side,
    person: game[side].kind === 'person' ? game[side].person : '',
    setup,
  });
}
