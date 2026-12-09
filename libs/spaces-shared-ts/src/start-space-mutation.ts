import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { spaceUserEntityId } from './participation-ids';
import { reconcileHostedLimit } from './reconcile-hosted-limit';
import { memberId, openSession } from './space-mutation-helpers';
import { changeSpaceRoomMembership } from './space-withdrawal';
import { spaceCreatedEvent } from './telemetry';

function assertSpaceUnclaimed(
  owner: string | undefined,
  actorAccountId: string | null
): void {
  if (owner !== undefined && owner !== actorAccountId) {
    throw new MutationError(
      'SPACE_TAKEN',
      'This space already belongs to another account.'
    );
  }
}

async function insertSpaceRow(
  ctx: MutationCtx,
  row: {
    readonly spaceId: string;
    readonly actorMemberId: string;
    readonly now: string;
    readonly hostingLimitReached: boolean;
  }
): Promise<void> {
  const { tx, env } = ctx;
  const { spaceId, actorMemberId, now, hostingLimitReached } = row;
  await tx.run(sql`
    INSERT INTO spaces (
      id, host_id, host_member_id, host_account_id, visibility,
      created_at, stopped_at, ended_at, hosting_limit_reached
    )
    VALUES (
      ${spaceId}, ${env.deviceId}, ${actorMemberId}, ${env.accountId}, ${'public'},
      ${now}, ${null}, ${null}, ${hostingLimitReached}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}

async function insertHostSeat(
  ctx: MutationCtx,
  spaceId: string,
  actorMemberId: string,
  now: string
): Promise<void> {
  const { tx, env } = ctx;
  await tx.run(sql`
    INSERT INTO spaces_users (
      id, space_id, user_id, created_at, created_by_account_id, joined, participation_revision, deleted_at
    )
    VALUES (
      ${spaceUserEntityId(spaceId, actorMemberId)}, ${spaceId},
      ${actorMemberId}, ${now}, ${env.accountId}, ${true}, ${0}, ${null}
    )
    ON CONFLICT (id) DO UPDATE SET
      deleted_at = NULL,
      joined = ${true},
      created_at = excluded.created_at,
      created_by_account_id = excluded.created_by_account_id
  `);
}

export const startSpaceMutation = defineMutation({
  name: 'startSpace',
  args: z.object({ spaceId: z.string().min(1) }),
  async run({ tx, env }, { spaceId }) {
    const actorAccountId = env.accountId;
    const actorMemberId = memberId(env);
    const now = env.now().toISOString();
    const existing = await tx.query<{ host_account_id: string }>(sql`
      SELECT host_account_id
      FROM spaces
      WHERE id = ${spaceId} AND deleted_at IS NULL
      LIMIT 1
    `);
    const owner = existing[0]?.host_account_id;
    assertSpaceUnclaimed(owner, actorAccountId);
    const outcome = await reconcileHostedLimit(tx, env, {
      spaceId,
      memberId: actorMemberId,
      now,
    });
    await insertSpaceRow(
      { tx, env },
      {
        spaceId,
        actorMemberId,
        now,
        hostingLimitReached: outcome === 'collapsed',
      }
    );
    await insertHostSeat({ tx, env }, spaceId, actorMemberId, now);
    await changeSpaceRoomMembership(
      { tx, env },
      spaceId,
      'joined',
      actorMemberId
    );
    await openSession(tx, env, spaceId, true);
    if (owner === undefined)
      await spaceCreatedEvent.record(
        { tx, env },
        {
          id: spaceId,
          attributes: { 'space.id': spaceId, 'subject.id': env.actorId },
        }
      );
  },
});

/**
 * The name older clients queued this mutation under (starting a space used to
 * be "creating" one). Kept so a mutation they queued before updating still
 * runs; new code calls `startSpace`.
 */
export const createSpaceMutation = defineMutation({
  name: 'createSpace',
  args: startSpaceMutation.args,
  run: startSpaceMutation.run,
});
