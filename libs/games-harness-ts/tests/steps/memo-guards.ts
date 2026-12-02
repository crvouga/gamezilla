import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { GameSessionProbe } from '@libs/game-session-harness-ts/game-session-probe';
import {
  type GameSession,
  gameSessionSchema,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';

// Runtime guards for values the steps park in `w.memo`, which holds `unknown`.

export type Guard<T> = (value: unknown) => value is T;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const isString: Guard<string> = (value): value is string =>
  typeof value === 'string';

export const isBoolean: Guard<boolean> = (value): value is boolean =>
  typeof value === 'boolean';

export const isNumber: Guard<number> = (value): value is number =>
  typeof value === 'number';

export function nullable<T>(guard: Guard<T>): Guard<T | null> {
  return (value): value is T | null => value === null || guard(value);
}

export function arrayOf<T>(guard: Guard<T>): Guard<T[]> {
  return (value): value is T[] => {
    if (!Array.isArray(value)) return false;
    const items: readonly unknown[] = value;
    return items.every(guard);
  };
}

export function recordOf<T>(
  guard: Guard<T>
): Guard<Readonly<Record<string, T>>> {
  return (value): value is Readonly<Record<string, T>> =>
    isRecord(value) && Object.values(value).every(guard);
}

export function oneOf<T extends string>(options: readonly T[]): Guard<T> {
  return (value): value is T => options.some((option) => option === value);
}

export function objectOf<T extends object>(
  fields: {
    readonly [K in keyof T]-?: Guard<T[K]>;
  }
): Guard<T> {
  const table: Readonly<Record<string, Guard<unknown>>> = fields;
  return (value): value is T =>
    isRecord(value) &&
    Object.entries(table).every(([key, guard]) => guard(value[key]));
}

export const isGameSession: Guard<GameSession> = (
  value
): value is GameSession => gameSessionSchema.safeParse(value).success;

const isGameSide: Guard<GameSide> = oneOf(GAME_SIDES);

const isMove = objectOf({ uci: isString, san: isString });

export const isMoveList = arrayOf(isMove);

export const isStringRecord = recordOf(isString);

export const isGameSessionProbe: Guard<GameSessionProbe> =
  objectOf<GameSessionProbe>({
    current: nullable(isGameSession),
    history: arrayOf(isGameSession),
    myId: isString,
    members: arrayOf(isString),
    mySide: nullable(isGameSide),
    waiting: isBoolean,
    privateSetup: nullable(
      objectOf({ arranged: isString, own: nullable(isString) })
    ),
    ownHand: nullable(isString),
    ownCommitment: nullable(isString),
    away: recordOf(isNumber),
    error: isString,
    connected: isBoolean,
    settled: isNumber,
    displayFen: isString,
    reviewPly: isNumber,
    live: isBoolean,
    gates: recordOf(isBoolean),
    receipt: objectOf({
      request: isString,
      reason: isString,
      pending: isBoolean,
    }),
  });

const hasMatchedGameIds = objectOf({
  id: isString,
  white_id: isString,
  black_id: isString,
  fen: isString,
});

// The matched-game fields the steps read; the record is the one this package
// stores under `multiplayer:game` and its offline-board keys.
export function isMultiplayerGame(value: unknown): value is MultiplayerGame {
  return hasMatchedGameIds(value);
}
