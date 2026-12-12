import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import type { SpacePresenceRole } from '@libs/permissions-shared-ts/permission-catalog';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { areFriends } from './friendship-sql';

import { spaceUserEntityId } from './participation-ids';
import { isSpaceHostActor } from './space-participation-policy';

type SpaceHostRow = {
  readonly host_id: string | null;
  readonly host_member_id: string | null;
  readonly host_account_id: string | null;
};

export type SpaceActor = {
  readonly memberId: string;
  readonly accountId: string | null;
  readonly deviceId: string;
};

function hostsSpace(row: SpaceHostRow, actor: SpaceActor): boolean {
  const hostId = row.host_id ?? '';
  return isSpaceHostActor({
    hostId,
    hostMemberId: row.host_member_id ?? row.host_account_id ?? hostId,
    hostAccountId: row.host_account_id,
    memberId: actor.memberId,
    accountId: actor.accountId,
    deviceId: actor.deviceId,
  });
}

async function joinedSpace(
  db: Pick<SqlClient, 'query'>,
  spaceId: string,
  actor: SpaceActor
): Promise<boolean> {
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM spaces_users
    WHERE id = ${spaceUserEntityId(spaceId, actor.memberId)}
      AND deleted_at IS NULL
      AND joined = ${true}
    LIMIT 1
  `);
  return rows.length > 0;
}

export async function storedSpacePresence(
  db: Pick<SqlClient, 'query'>,
  spaceId: string,
  actor: SpaceActor
): Promise<SpacePresenceRole | null> {
  const rows = await db.query(sql<SpaceHostRow>`
    SELECT host_id, host_member_id, host_account_id
    FROM spaces WHERE id = ${spaceId}
      AND deleted_at IS NULL AND (stopped_at IS NULL AND ended_at IS NULL) LIMIT 1
  `);
  const row = rows[0];
  if (row === undefined || (row.host_id ?? '').length === 0) return null;
  if (hostsSpace(row, actor)) return 'host';
  return (await joinedSpace(db, spaceId, actor)) ? 'guest' : null;
}

type LiveSpaceRow = {
  readonly visibility: string | null;
  readonly host_member_id: string | null;
  readonly host_account_id: string | null;
};

async function isListed(
  db: Pick<SqlClient, 'query'>,
  spaceId: string,
  actor: SpaceActor
): Promise<boolean> {
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM spaces_users
    WHERE id = ${spaceUserEntityId(spaceId, actor.memberId)}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows.length > 0;
}

export async function storedSpaceJoinScope(
  db: Pick<SqlClient, 'query'>,
  spaceId: string,
  actor: SpaceActor
): Promise<AccessScope | null> {
  const rows = await db.query(sql<LiveSpaceRow>`
    SELECT visibility, host_member_id, host_account_id
    FROM spaces WHERE id = ${spaceId}
      AND deleted_at IS NULL AND (stopped_at IS NULL AND ended_at IS NULL)
    LIMIT 1
  `);
  const row = rows[0];
  if (row === undefined) return null;
  return {
    spacePresence: await storedSpacePresence(db, spaceId, actor),
    spaceAdmission: {
      visibility: row.visibility ?? 'private',
      listed: await isListed(db, spaceId, actor),
      friendOfHost: await areFriends(db, {
        viewerMemberId: actor.memberId,
        hostAccountId: row.host_account_id,
        hostMemberId: row.host_member_id,
      }),
    },
  };
}
