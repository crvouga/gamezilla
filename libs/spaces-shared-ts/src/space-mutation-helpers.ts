import { decideInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import { present } from '@pkgs/assert-root-shared-ts/present';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import {
  resolveSpaceMemberId,
  spaceOpenSessionEntityId,
} from './participation-ids';
import { isSpaceHostActor } from './space-participation-policy';
import { changeSpaceRoomMembership } from './space-withdrawal';
import type { SpaceActor } from './stored-space-presence';
import { storedSpacePresence } from './stored-space-presence';

type SpaceHostRow = {
  readonly host_id: string | null;
  readonly host_member_id: string | null;
  readonly host_account_id: string | null;
  readonly stopped_at: string | null;
  readonly ended_at: string | null;
  readonly visibility: string | null;
};

export const spaceIdArgs = z.object({ spaceId: z.string().min(1) });

export function spaceActorId(env: MutationEnv): string {
  const id = env.accountId ?? env.actorId;
  if (id.length === 0) {
    throw new MutationError('SPACE_NOT_SIGNED_IN', 'Sign in to manage spaces.');
  }
  return id;
}

export function memberId(env: MutationEnv): string {
  return resolveSpaceMemberId(spaceActorId(env));
}

export async function getSpaceHost(
  tx: MutationDb,
  spaceId: string
): Promise<SpaceHostRow> {
  const rows = await tx.query(sql<SpaceHostRow>`
    SELECT host_id, host_member_id, host_account_id, stopped_at, ended_at, visibility
    FROM spaces WHERE id = ${spaceId} LIMIT 1
  `);
  const row = rows[0];
  if (row === undefined || row.host_id === null || row.host_id.length === 0) {
    throw new MutationError('SPACE_NOT_FOUND', 'Space not found.');
  }
  return row;
}

export function hostMemberId(row: SpaceHostRow): string {
  return (
    row.host_member_id ??
    row.host_account_id ??
    present(row.host_id, 'row.host_id')
  );
}

export function isHost(env: MutationEnv, row: SpaceHostRow): boolean {
  return isSpaceHostActor({
    hostId: present(row.host_id, 'row.host_id'),
    hostMemberId: hostMemberId(row),
    hostAccountId: row.host_account_id,
    memberId: memberId(env),
    accountId: env.accountId,
    deviceId: env.deviceId,
  });
}

export function spaceActorOf(env: MutationEnv): SpaceActor {
  return {
    memberId: memberId(env),
    accountId: env.accountId,
    deviceId: env.deviceId,
  };
}

export async function decideSpacePermission(
  tx: MutationDb,
  env: MutationEnv,
  args: { readonly spaceId: string; readonly permission: AppPermission }
): ReturnType<typeof decideInMutation> {
  await getSpaceHost(tx, args.spaceId);
  return decideInMutation({ tx, env }, args.permission, {
    spacePresence: await storedSpacePresence(
      tx,
      args.spaceId,
      spaceActorOf(env)
    ),
  });
}

export async function requireSpacePermission(
  tx: MutationDb,
  env: MutationEnv,
  args: {
    readonly spaceId: string;
    readonly permission: AppPermission;
    readonly message: string;
  }
): Promise<void> {
  const decision = await decideSpacePermission(tx, env, args);
  if (!decision.allowed) {
    throw new MutationError('SPACE_PERMISSION_DENIED', args.message);
  }
}

export async function openSession(
  tx: MutationDb,
  env: MutationEnv,
  spaceId: string,
  joinAnnounced = false
): Promise<void> {
  const id = spaceOpenSessionEntityId(env.deviceId, spaceId);
  const now = env.now().toISOString();
  const access = await tx.query(sql<{
    readonly participation_revision: number;
  }>`
    SELECT participation_revision FROM spaces_users
    WHERE space_id = ${spaceId} AND user_id = ${memberId(env)} AND deleted_at IS NULL
  `);
  const revision = access[0]?.participation_revision;
  if (revision === undefined)
    throw new MutationError(
      'SPACE_MEMBERSHIP_MISSING',
      'Choose Join to enter this space.'
    );
  await tx.run(sql`
    INSERT INTO spaces_open_sessions (
      id, space_id, device_id, opened_at, join_announced, participation_revision, deleted_at
    )
    VALUES (
      ${id},
      ${spaceId},
      ${env.deviceId},
      ${now},
      ${joinAnnounced},
      ${revision},
      ${null}
    )
    ON CONFLICT (id) DO UPDATE SET
      deleted_at = NULL,
      opened_at = excluded.opened_at,
      join_announced = excluded.join_announced,
      participation_revision = excluded.participation_revision,
      space_id = excluded.space_id,
      device_id = excluded.device_id
  `);
}

export async function closeSession(
  tx: MutationDb,
  env: MutationEnv,
  spaceId: string
): Promise<void> {
  const now = env.now().toISOString();
  await tx.run(sql`
    UPDATE spaces_open_sessions
    SET deleted_at = ${now}
    WHERE space_id = ${spaceId}
      AND device_id = ${env.deviceId}
      AND deleted_at IS NULL
  `);
}

export async function stopSpace(
  tx: MutationDb,
  env: MutationEnv,
  spaceId: string
): Promise<void> {
  await changeSpaceRoomMembership(
    { tx, env },
    spaceId,
    'stopped',
    memberId(env)
  );
  const now = env.now().toISOString();
  await tx.run(sql`
    UPDATE spaces SET stopped_at = ended_at
    WHERE id = ${spaceId} AND stopped_at IS NULL AND ended_at IS NOT NULL
  `);
  await tx.run(sql`
    UPDATE spaces
    SET stopped_at = ${now},
        ended_at = ${now},
        host_id = ${env.deviceId},
        host_member_id = ${memberId(env)},
        host_account_id = ${env.accountId}
    WHERE id = ${spaceId} AND (stopped_at IS NULL AND ended_at IS NULL)
  `);
  await tx.run(sql`
    UPDATE spaces_open_sessions
    SET deleted_at = ${now}
    WHERE space_id = ${spaceId} AND deleted_at IS NULL
  `);
  await tx.run(sql`
    UPDATE spaces_open_sessions
    SET deleted_at = ${now}
    WHERE deleted_at IS NULL
      AND space_id IN (SELECT id FROM spaces WHERE (stopped_at IS NOT NULL OR ended_at IS NOT NULL))
  `);
}
