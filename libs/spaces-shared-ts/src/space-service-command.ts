import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import { ROOM_PRESENCE_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type { GameCommandContext } from './game';
import { MemberLeft, SpaceEnded } from './space-log-messages';
import {
  nextSpaceAway,
  SpaceAwayChanged,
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
  (value): value is { present: readonly string[] } =>
    isPlainRecord(value) &&
    Array.isArray(value['present']) &&
    value['present'].every((id) => typeof id === 'string')
);

export function spacePresenceCommand(
  state: RoomState,
  present: readonly string[]
): ReturnType<typeof ObserveSpacePresence> | null {
  return spaceAwayChanges(state, present)
    ? ObserveSpacePresence({ present: [...present].sort() })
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
    if (!spaceAwayChanges(state, command.payload.present))
      return {
        ok: false,
        error: { type: ROOM_ERROR_TYPE.conflict, reason: 'presence unchanged' },
      };
    return {
      ok: true,
      events: [
        SpaceAwayChanged({
          away: nextSpaceAway(state, command.payload.present, ctx.ts),
        }),
      ],
    };
  });
