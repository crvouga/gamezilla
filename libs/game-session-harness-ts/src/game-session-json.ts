import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { gameSessionSchema } from '@libs/game-session-shared-ts/game-session-state';
import type { JsonCheck } from './json-shape';
import { listOf } from './json-shape';

export const isGameSession: JsonCheck = (value) =>
  gameSessionSchema.safeParse(value).success;

const gameSessionListCheck = listOf(isGameSession);

export function isGameSessionList(
  value: unknown
): value is readonly GameSession[] {
  return gameSessionListCheck(value);
}
