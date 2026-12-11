import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { MessageRouter } from '@pkgs/message-shared-ts/router';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import type { GameCommandContext } from './game';
import { SpaceMembersRoomAttr } from './space-members-messages';

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function validateMemberPayload(p: unknown): p is { readonly memberId: string } {
  return isPlainRecord(p) && isNonEmptyString(p['memberId']);
}

function validateLeftPayload(
  p: unknown
): p is { readonly memberId: string; readonly by?: string } {
  return (
    isPlainRecord(p) &&
    isNonEmptyString(p['memberId']) &&
    (p['by'] === undefined || isNonEmptyString(p['by']))
  );
}

function validateRenamedPayload(p: unknown): p is { readonly title: string } {
  return isPlainRecord(p) && isNonEmptyString(p['title']);
}

function validateEmptyPayload(p: unknown): p is Record<string, never> {
  return isPlainRecord(p) && Object.keys(p).length === 0;
}

export const spaceLogCmdNs = createMessageNamespace('space-log-cmd');
export const AnnounceMemberJoined = spaceLogCmdNs(
  'announce-member-joined',
  validateMemberPayload
);
export const AnnounceRenamed = spaceLogCmdNs(
  'announce-renamed',
  validateRenamedPayload
);
export const spaceLogEvtNs = createMessageNamespace('space-log-evt');
export const MemberJoined = spaceLogEvtNs(
  'member-joined',
  validateMemberPayload
);
export const MemberLeft = spaceLogEvtNs('member-left', validateLeftPayload);
export const SpaceRenamed = spaceLogEvtNs('renamed', validateRenamedPayload);
export const SpaceEnded = spaceLogEvtNs('ended', validateEmptyPayload);

export const spaceLogCommandRouter: MessageRouter<
  RoomState,
  GameCommandContext,
  HandleResult
> = createMessageRouter<RoomState, GameCommandContext, HandleResult>(
  spaceLogCmdNs
)
  .on(AnnounceMemberJoined, (_state, ctx, cmd) => {
    if (cmd.payload.memberId !== ctx.identity) {
      return {
        ok: false,
        error: {
          type: ROOM_ERROR_TYPE.unauthorized,
          reason: 'cannot announce join for another member',
        },
      };
    }
    return {
      ok: true,
      events: [MemberJoined({ memberId: cmd.payload.memberId })],
    };
  })
  .on(AnnounceRenamed, (_state, _identity, cmd) => ({
    ok: true,
    events: [SpaceRenamed({ title: cmd.payload.title })],
  }));

export const spaceLogEventReducer: MessageRouter<RoomState, void, RoomState> =
  createMessageRouter<RoomState, void, RoomState>(spaceLogEvtNs)
    .on(MemberJoined, (state) => state)
    .on(MemberLeft, (state) => state)
    .on(SpaceRenamed, (state) => state)
    .on(SpaceEnded, (state) => ({
      ...state,
      ...SpaceMembersRoomAttr.stopped(true),
      ...SpaceDeviceControlAttr.controls({}),
      ...SpaceDeviceControlAttr.roster([]),
      ...SpaceMembersRoomAttr.seats({}),
    }));
