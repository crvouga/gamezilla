import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { spaceUserEntityId } from './participation-ids';
import type { SpaceActor } from './stored-space-presence';
import { storedSpacePresence } from './stored-space-presence';

async function areFriends(
  tx: Pick<SqlClient, 'query'>,
  args: {
    readonly viewerMemberId: string;
    readonly hostAccountId: string | null;
    readonly hostMemberId: string | null;
  }
): Promise<boolean> {
  const hostAccountId = args.hostAccountId ?? '';
  const hostMemberId = args.hostMemberId ?? '';
  if (args.viewerMemberId.length === 0) {
    return false;
  }
  const rows = await tx.query(sql<{ readonly id: string }>`
    SELECT id
    FROM friends_friendships
    WHERE deleted_at IS NULL
      AND (
        (
          user_low = ${args.viewerMemberId}
          AND (
            user_high = ${hostAccountId}
            OR user_high = ${hostMemberId}
          )
        )
        OR (
          user_high = ${args.viewerMemberId}
          AND (
            user_low = ${hostAccountId}
            OR user_low = ${hostMemberId}
          )
        )
      )
    LIMIT 1
  `);
  return rows.length > 0;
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
