import { decideResourceGrant } from '@libs/permissions-shared-ts/decide-resource-grant';
import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { GameSession } from './game-session-state';

export const GAME_SESSION_CREATOR_KEYS: readonly AppGrantKey[] = [
  PERMISSION.gameSessionConfigure,
  PERMISSION.gameSessionInvite,
  PERMISSION.gameSessionBot,
  PERMISSION.gameSessionStart,
  PERMISSION.gameSessionCancel,
  PERMISSION.gameSessionRunLocal,
];

export function gameSessionCreatorScoped(key: AppGrantKey): boolean {
  return GAME_SESSION_CREATOR_KEYS.includes(key);
}

export function gameSessionCreatorCan(
  game: Pick<GameSession, 'creator'> | null,
  actor: string,
  key: AppGrantKey
): boolean {
  return decideResourceGrant({
    actorId: actor,
    key,
    scope: { gameSessionCreatorId: game?.creator ?? '' },
  }).allowed;
}
