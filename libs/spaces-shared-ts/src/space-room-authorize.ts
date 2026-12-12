import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Message } from '@pkgs/message-shared-ts/message';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import {
  ROOM_PRESENCE_IDENTITY,
  ROOM_SCHEDULER_IDENTITY,
} from '@pkgs/room-root-shared-ts/builtin';
import {
  ROOM_SERVICE_GRANT,
  ROOM_SERVICE_IDENTITY,
} from '@pkgs/room-root-shared-ts/service-identity';
import type { RoomCommand } from '@pkgs/room-root-shared-ts/types';
import type { GameDefinition } from './game';
import { gameModules } from './game-modules';
import {
  ChangeLesson,
  ChooseLesson,
  CLASSROOM_SCREEN,
  SelectGame,
  ShowGameScreen,
} from './games';
import { SpaceDeviceCommand } from './space-device-control';
import { AnnounceRenamed } from './space-log-messages';
import {
  ApplySpaceMembership,
  ApplySpaceRestrictions,
} from './space-service-command';

export const SPACE_ROOM_GRANT_KEYS = [
  PERMISSION.spacesParticipate,
  PERMISSION.spacesRunRoom,
  PERMISSION.spacesSelectGame,
  PERMISSION.spacesLeave,
  PERMISSION.spacesStop,
  PERMISSION.spacesEnd,
  PERMISSION.spacesRename,
  PERMISSION.spacesShowScreen,
  PERMISSION.spacesLeadPuzzle,
  PERMISSION.spacesLeadClassroom,
] as const;
type Verdict = { ok: true } | { ok: false; reason: string };
type RequiredGrant = {
  readonly key: AppGrantKey | typeof ROOM_SERVICE_GRANT;
  readonly reason: string;
};

function spaceCommandGrant(msg: Message): RequiredGrant | null {
  if (
    msg.type === ChooseLesson.type ||
    msg.type === ChangeLesson.type ||
    (ShowGameScreen.is(msg) && msg.payload.screen === CLASSROOM_SCREEN)
  )
    return {
      key: PERMISSION.spacesLeadClassroom,
      reason: 'only the host leads the classroom',
    };
  if (msg.type === ShowGameScreen.type)
    return {
      key: PERMISSION.spacesShowScreen,
      reason: 'only the host changes what the space shows',
    };
  if (msg.type === SelectGame.type)
    return {
      key: PERMISSION.spacesSelectGame,
      reason: 'only the host makes the game choice',
    };
  if (msg.type === AnnounceRenamed.type)
    return {
      key: PERMISSION.spacesRename,
      reason: 'only the host renames the space',
    };
  return null;
}

const SYSTEM_IDENTITIES: ReadonlySet<string> = new Set<string>([
  ROOM_SERVICE_IDENTITY,
  ROOM_PRESENCE_IDENTITY,
  ROOM_SCHEDULER_IDENTITY,
]);

const NOT_JOINED_REFUSAL: Verdict = {
  ok: false,
  reason: 'join the space before sending commands',
};

function isServiceCommand(msg: Message): boolean {
  return (
    msg.type === ApplySpaceMembership.type ||
    msg.type === ApplySpaceRestrictions.type
  );
}

function serviceVerdict(grants: readonly string[]): Verdict {
  return grants.includes(ROOM_SERVICE_GRANT)
    ? { ok: true }
    : { ok: false, reason: 'requires the space service' };
}

function isUnjoinedSender(
  identity: string,
  topic: string,
  grants: readonly string[],
  matchRooms: ReadonlySet<string>
): boolean {
  return (
    !SYSTEM_IDENTITIES.has(identity) &&
    !grants.includes(PERMISSION.spacesParticipate) &&
    !matchRooms.has(present(topic.split(':')[0], "topic.split(':')[0]"))
  );
}

function requiredGrantFor(
  msg: Message,
  topic: string,
  modules: readonly GameDefinition[]
): RequiredGrant | null {
  let required = spaceCommandGrant(msg);
  for (const game of modules)
    required ??= game.permissionForCommand?.(msg, topic) ?? null;
  return required;
}

export function createSpaceRoomAuthorizer(
  games: readonly GameDefinition[]
): (
  identity: string,
  topic: string,
  command: RoomCommand,
  grants: readonly string[]
) => Promise<Verdict> {
  const modules = gameModules(games);
  const matchRooms = new Set<string>(
    modules.flatMap((game) => game.matchRooms?.map((room) => room.name) ?? [])
  );
  return (identity, topic, command, grants) => {
    if (isUnjoinedSender(identity, topic, grants, matchRooms))
      return Promise.resolve(NOT_JOINED_REFUSAL);
    let msg = isMessageEnvelope(command.payload) ? command.payload : null;
    if (msg?.type === SpaceDeviceCommand.type) {
      if (
        !SpaceDeviceCommand.is(msg) ||
        msg.payload.command.type === SpaceDeviceCommand.type
      )
        return Promise.resolve({
          ok: false,
          reason: 'invalid device command envelope',
        });
      msg = msg.payload.command;
    }
    if (msg === null) return Promise.resolve({ ok: true });
    if (isServiceCommand(msg)) return Promise.resolve(serviceVerdict(grants));
    const required = requiredGrantFor(msg, topic, modules);
    return Promise.resolve(
      required === null || grants.includes(required.key)
        ? { ok: true }
        : { ok: false, reason: required.reason }
    );
  };
}
