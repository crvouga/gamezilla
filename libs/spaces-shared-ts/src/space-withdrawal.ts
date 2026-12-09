import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';

export const spaceRoomMembershipChanged = createMessageNamespace(
  'space',
  'membership'
)(
  'changed',
  (
    value
  ): value is {
    id: string;
    spaceId: string;
    memberId: string;
    change: 'joined' | 'left' | 'stopped' | 'ended';
    by?: string;
  } =>
    isPlainRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['spaceId'] === 'string' &&
    typeof value['memberId'] === 'string' &&
    ['joined', 'left', 'stopped', 'ended'].includes(String(value['change'])) &&
    (value['by'] === undefined || typeof value['by'] === 'string')
);

type MembershipChange = {
  readonly spaceId: string;
  readonly change: 'joined' | 'left' | 'stopped';
  readonly memberId: string;
  readonly by?: string;
};

async function sendMembershipChange(
  ctx: MutationCtx,
  { spaceId, change, memberId, by }: MembershipChange
): Promise<string> {
  const id = ctx.env.createId();
  await new Outbox(ctx).send({
    id,
    message: spaceRoomMembershipChanged({
      id,
      spaceId,
      memberId,
      change,
      ...(by === undefined ? {} : { by }),
    }),
  });
  return id;
}

export function changeSpaceRoomMembership(
  ctx: MutationCtx,
  spaceId: string,
  change: 'joined' | 'left' | 'stopped',
  memberId: string
): Promise<string> {
  return sendMembershipChange(ctx, { spaceId, change, memberId });
}

export function removeSpaceRoomMember(
  ctx: MutationCtx,
  spaceId: string,
  { memberId, by }: { readonly memberId: string; readonly by: string }
): Promise<string> {
  return sendMembershipChange(ctx, {
    spaceId,
    change: 'left',
    memberId,
    by,
  });
}
