import { decideInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { spaceUserEntityId } from './participation-ids';
import {
  getSpaceHost,
  isHost,
  memberId,
  openSession,
  spaceIdArgs,
} from './space-mutation-helpers';
import { isSpaceStopped } from './space-participation-policy';
import { spaceActorOf } from './space-permission';
import { changeSpaceRoomMembership } from './space-withdrawal';
import { playerJoinedEvent } from './telemetry';

type SpaceHost = Awaited<ReturnType<typeof getSpaceHost>>;

function assertSpaceNotStopped(row: SpaceHost): void {
  if (isSpaceStopped(row)) {
    throw new MutationError('SPACE_STOPPED', 'This space has stopped.');
  }
}

async function assertMayJoin(ctx: MutationCtx, spaceId: string): Promise<void> {
  const { storedSpaceJoinScope } = await import('./stored-space-join-scope');
  const scope = await storedSpaceJoinScope(
    ctx.tx,
    spaceId,
    spaceActorOf(ctx.env)
  );
  const decision =
    scope === null
      ? null
      : await decideInMutation(ctx, PERMISSION.spacesJoin, scope);
  if (decision?.allowed !== true) {
    throw new MutationError(
      'SPACE_VISIBILITY_DENIED',
      'Not allowed to join this space.'
    );
  }
}

async function registerParticipant(
  ctx: MutationCtx,
  spaceId: string,
  participantEntityId: string,
  actorMemberId: string
): Promise<void> {
  const now = ctx.env.now().toISOString();
  await ctx.tx.run(sql`
    INSERT INTO spaces_users (
      id, space_id, user_id, created_at, created_by_account_id, joined, participation_revision, deleted_at
    )
    VALUES (
      ${participantEntityId}, ${spaceId}, ${actorMemberId}, ${now}, ${ctx.env.accountId}, ${true}, ${0}, ${null}
    )
    ON CONFLICT (id) DO UPDATE SET
      deleted_at = NULL,
      joined = ${true},
      created_at = excluded.created_at,
      created_by_account_id = excluded.created_by_account_id
  `);
}

async function transferHostIfHosting(
  ctx: MutationCtx,
  row: SpaceHost,
  spaceId: string,
  actorMemberId: string
): Promise<void> {
  const actorAccountId = ctx.env.accountId;
  if (!isHost(ctx.env, row)) return;
  if (
    row.host_member_id === actorMemberId &&
    row.host_account_id === actorAccountId
  ) {
    return;
  }
  await ctx.tx.run(sql`
    UPDATE spaces
    SET host_member_id = ${actorMemberId}, host_account_id = ${actorAccountId}
    WHERE id = ${spaceId}
  `);
}

export const joinSpaceMutation = defineMutation({
  name: 'joinSpace',
  args: spaceIdArgs,
  pendingUx: 'pending',
  async run(ctx, { spaceId }) {
    const { tx, env } = ctx;
    const row = await getSpaceHost(tx, spaceId);
    assertSpaceNotStopped(row);
    const actorMemberId = memberId(env);
    const id = spaceUserEntityId(spaceId, actorMemberId);
    const present = await tx.query(sql<{ readonly id: string }>`
      SELECT id FROM spaces_users
      WHERE id = ${id} AND deleted_at IS NULL
      LIMIT 1
    `);
    const alreadyParticipant = present.length > 0;
    await assertMayJoin(ctx, spaceId);
    if (!alreadyParticipant) {
      await registerParticipant(ctx, spaceId, id, actorMemberId);
    }
    await tx.run(
      sql`UPDATE spaces_users SET joined = ${true} WHERE id = ${id} AND deleted_at IS NULL`
    );
    await transferHostIfHosting(ctx, row, spaceId, actorMemberId);
    const membershipEventId = await changeSpaceRoomMembership(
      { tx, env },
      spaceId,
      'joined',
      actorMemberId
    );
    await openSession(tx, env, spaceId);
    if (!alreadyParticipant)
      await playerJoinedEvent.record(
        { tx, env },
        {
          id: membershipEventId,
          attributes: { 'space.id': spaceId, 'subject.id': env.actorId },
        }
      );
  },
});
