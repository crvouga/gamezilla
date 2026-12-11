import {
  isSpaceDeviceRoster,
  spaceDevicePresenceEvents,
  spaceDeviceRosterChanges,
} from '@libs/spaces-device-shared-ts/space-device-state';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import { ROOM_PRESENCE_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type {
  HandleResult,
  RoomActor,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type { GameCommandContext } from './game';
import { MemberLeft, SpaceEnded } from './space-log-messages';
import {
  nextSpaceAway,
  SpaceAwayChanged,
  SpaceHostObserved,
  SpaceMembersRoomAttr,
  SpaceRestrictionsChanged,
  SpaceSeatJoined,
  SpaceSeatLeft,
  spaceAwayChanges,
  spaceRestrictionPairs,
} from './space-members-messages';

export const spaceServiceCmdNs = createMessageNamespace('space-service-cmd');
export const ApplySpaceMembership = spaceServiceCmdNs(
  'apply-membership',
  (
    value
  ): value is {
    memberId: string;
    change: 'joined' | 'left' | 'stopped' | 'ended';
    by?: string;
  } =>
    isPlainRecord(value) &&
    typeof value['memberId'] === 'string' &&
    value['memberId'].length > 0 &&
    ['joined', 'left', 'stopped', 'ended'].includes(String(value['change'])) &&
    (value['by'] === undefined ||
      (typeof value['by'] === 'string' && value['by'].length > 0))
);

export const ApplySpaceRestrictions = spaceServiceCmdNs(
  'apply-restrictions',
  (value): value is { blocks: readonly (readonly [string, string])[] } =>
    isPlainRecord(value) &&
    Array.isArray(value['blocks']) &&
    value['blocks'].every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((id) => typeof id === 'string' && id.length > 0)
    )
);

export const ObserveSpacePresence = spaceServiceCmdNs(
  'observe-presence',
  (
    value
  ): value is {
    present: readonly string[];
    roster?: readonly RoomActor[];
    hostMemberId?: string;
  } =>
    isPlainRecord(value) &&
    Array.isArray(value['present']) &&
    value['present'].every((id) => typeof id === 'string') &&
    (value['hostMemberId'] === undefined ||
      (typeof value['hostMemberId'] === 'string' &&
        value['hostMemberId'].length > 0)) &&
    (value['roster'] === undefined || isSpaceDeviceRoster(value['roster']))
);

export function spacePresenceCommand(
  state: RoomState,
  present: readonly string[],
  roster?: readonly RoomActor[],
  authorities: readonly string[] = []
): ReturnType<typeof ObserveSpacePresence> | null {
  const hostMemberId = authorities[0];
  return (hostMemberId !== undefined &&
    SpaceMembersRoomAttr.hostMemberId.from(state) !== hostMemberId) ||
    spaceAwayChanges(state, present) ||
    (roster !== undefined && spaceDeviceRosterChanges(state, roster))
    ? ObserveSpacePresence({
        present: [...present].sort(),
        ...(hostMemberId === undefined ? {} : { hostMemberId }),
        ...(roster === undefined ? {} : { roster }),
      })
    : null;
}

export const spaceServiceCommandRouter = createMessageRouter<
  RoomState,
  GameCommandContext,
  HandleResult
>(spaceServiceCmdNs)
  .on(ApplySpaceMembership, (_state, ctx, command) => {
    if (ctx.identity !== ROOM_SERVICE_IDENTITY)
      return {
        ok: false,
        error: {
          type: ROOM_ERROR_TYPE.unauthorized,
          reason: 'requires the space service',
        },
      };
    const { memberId, by } = command.payload;
    return {
      ok: true,
      events:
        command.payload.change === 'stopped' ||
        command.payload.change === 'ended'
          ? [SpaceEnded({})]
          : command.payload.change === 'joined'
            ? [SpaceSeatJoined({ memberId })]
            : [
                SpaceSeatLeft({ memberId }),
                MemberLeft(by === undefined ? { memberId } : { memberId, by }),
              ],
    };
  })
  .on(ApplySpaceRestrictions, (_state, ctx, command) => {
    if (ctx.identity !== ROOM_SERVICE_IDENTITY)
      return {
        ok: false,
        error: {
          type: ROOM_ERROR_TYPE.unauthorized,
          reason: 'requires the space service',
        },
      };
    return {
      ok: true,
      events: [
        SpaceRestrictionsChanged({
          pairs: spaceRestrictionPairs(command.payload.blocks),
        }),
      ],
    };
  })
  .on(ObserveSpacePresence, (state, ctx, command) => {
    if (ctx.identity !== ROOM_PRESENCE_IDENTITY)
      return {
        ok: false,
        error: {
          type: ROOM_ERROR_TYPE.unauthorized,
          reason: 'requires the room engine',
        },
      };
    const awayChanged = spaceAwayChanges(state, command.payload.present);
    const roster = command.payload.roster;
    const rosterChanged =
      roster !== undefined && spaceDeviceRosterChanges(state, roster);
    const host = command.payload.hostMemberId;
    const hostChanged =
      host !== undefined &&
      SpaceMembersRoomAttr.hostMemberId.from(state) !== host;
    if (!awayChanged && !rosterChanged && !hostChanged)
      return {
        ok: false,
        error: { type: ROOM_ERROR_TYPE.conflict, reason: 'presence unchanged' },
      };
    return {
      ok: true,
      events: [
        ...(hostChanged ? [SpaceHostObserved({ memberId: host })] : []),
        ...(awayChanged
          ? [
              SpaceAwayChanged({
                away: nextSpaceAway(state, command.payload.present, ctx.ts),
              }),
            ]
          : []),
        ...(rosterChanged
          ? spaceDevicePresenceEvents(state, roster, ctx.commandId)
          : []),
      ],
    };
  });
