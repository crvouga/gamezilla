import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { GameSessionOperation } from './game-session-choice';
import {
  ChangeGameSession,
  ChangeLocalGameSession,
  EndLocalGameSessionOnTime,
  PlayGameSessionBot,
} from './game-session-commands';

export const GAME_SESSION_GRANT_KEYS = [
  PERMISSION.gameSessionCreate,
  PERMISSION.gameSessionConfigure,
  PERMISSION.gameSessionInvite,
  PERMISSION.gameSessionBot,
  PERMISSION.gameSessionStart,
  PERMISSION.gameSessionCancel,
  PERMISSION.gameSessionJoin,
  PERMISSION.gameSessionWatch,
  PERMISSION.gameSessionPlay,
] as const;

const GAME_SESSION_OPERATION_PERMISSION: Record<
  GameSessionOperation,
  AppGrantKey
> = {
  create: PERMISSION.gameSessionCreate,
  rematch: PERMISSION.gameSessionCreate,
  invite: PERMISSION.gameSessionInvite,
  revoke: PERMISSION.gameSessionInvite,
  difficulty: PERMISSION.gameSessionBot,
  start: PERMISSION.gameSessionStart,
  cancel: PERMISSION.gameSessionCancel,
  accept: PERMISSION.gameSessionJoin,
  decline: PERMISSION.gameSessionJoin,
  claim: PERMISSION.gameSessionJoin,
  release: PERMISSION.gameSessionJoin,
  ready: PERMISSION.gameSessionJoin,
  unready: PERMISSION.gameSessionJoin,
  move: PERMISSION.gameSessionPlay,
  commit: PERMISSION.gameSessionPlay,
  reclaim: PERMISSION.gameSessionPlay,
  resign: PERMISSION.gameSessionPlay,
  offer: PERMISSION.gameSessionPlay,
  agree: PERMISSION.gameSessionPlay,
  reject: PERMISSION.gameSessionPlay,
  claimWin: PERMISSION.gameSessionPlay,
  swap: PERMISSION.gameSessionConfigure,
  untimed: PERMISSION.gameSessionConfigure,
  take: PERMISSION.gameSessionConfigure,
  local: PERMISSION.gameSessionConfigure,
  open: PERMISSION.gameSessionConfigure,
  close: PERMISSION.gameSessionConfigure,
  clock: PERMISSION.gameSessionConfigure,
  rules: PERMISSION.gameSessionConfigure,
};

export function gameSessionPermission(
  operation: GameSessionOperation
): AppGrantKey {
  return GAME_SESSION_OPERATION_PERMISSION[operation];
}

const CHANGE_REASONS: Partial<Record<AppGrantKey, string>> = {
  [PERMISSION.gameSessionCreate]: 'only the host creates a Game Session',
  [PERMISSION.gameSessionStart]: 'only the creator starts the Game Session',
  [PERMISSION.gameSessionCancel]: 'only the creator cancels the Game Session',
  [PERMISSION.gameSessionJoin]: 'not in the space',
  [PERMISSION.gameSessionPlay]: 'not in the space',
};

function changeReason(key: AppGrantKey): string {
  return CHANGE_REASONS[key] ?? 'only the creator configures the Game Session';
}

export function gameSessionCommandPermission(
  command: Message
): { readonly key: AppGrantKey; readonly reason: string } | null {
  if (PlayGameSessionBot.is(command) && 'move' in command.payload)
    return {
      key: PERMISSION.gameSessionBot,
      reason: 'only the creator moves a bot',
    };
  if (EndLocalGameSessionOnTime.is(command))
    return {
      key: PERMISSION.gameSessionCreate,
      reason: 'only the creator runs a solo clock',
    };
  const choice = ChangeLocalGameSession.is(command)
    ? command.payload.choice
    : ChangeGameSession.is(command)
      ? command.payload
      : null;
  if (choice === null) return null;
  const key = gameSessionPermission(choice.operation);
  const reason = changeReason(key);
  return { key, reason };
}
