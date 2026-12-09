import { friendIdsForMemberSql } from '@libs/spaces-shared-ts/actor-visible-spaces-sql';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type LiveSpaceIdRow = {
  readonly id: string;
  readonly hosted_by_viewer: number;
};

export function sharedLiveSpaceIdsSql(args: {
  readonly memberId: string;
  readonly deviceId: string;
}): Sql<LiveSpaceIdRow> {
  const friendIds = friendIdsForMemberSql(args.memberId);
  return sql<LiveSpaceIdRow>`
    SELECT id, CASE WHEN
      COALESCE(NULLIF(host_member_id, ''), NULLIF(host_account_id, '')) = ${args.memberId}
      OR (NULLIF(host_member_id, '') IS NULL AND NULLIF(host_account_id, '') IS NULL
          AND NULLIF(host_id, '') = ${args.deviceId})
      THEN 1 ELSE 0 END AS hosted_by_viewer
    FROM spaces
    WHERE (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND (
        host_member_id = ${args.memberId}
        OR host_account_id = ${args.memberId}
        OR id IN (
          SELECT space_id
          FROM spaces_users
          WHERE user_id = ${args.memberId} AND deleted_at IS NULL
        )
        OR host_account_id IN (SELECT friend_id FROM (${friendIds}))
        OR host_member_id IN (SELECT friend_id FROM (${friendIds}))
        OR id IN (
          SELECT space_id
          FROM spaces_users
          WHERE deleted_at IS NULL
            AND joined = ${true}
            AND user_id IN (SELECT friend_id FROM (${friendIds}))
        )
      )
    ORDER BY created_at DESC, id
  `;
}

/** The most stopped spaces the lobby lists, newest first. */
export const STOPPED_SPACES_SHOWN = 20;

/**
 * The spaces the viewer hosted that have since stopped, most recently
 * stopped first. A stopped space is never deleted; only its host sees it
 * here (everyone else's lobby stops listing it).
 */
export function stoppedHostedSpaceIdsSql(args: {
  readonly memberId: string;
}): Sql<{ readonly id: string }> {
  return sql<{ readonly id: string }>`
    SELECT id
    FROM spaces
    WHERE (stopped_at IS NOT NULL OR ended_at IS NOT NULL)
      AND deleted_at IS NULL
      AND (
        host_member_id = ${args.memberId}
        OR host_account_id = ${args.memberId}
      )
    ORDER BY COALESCE(stopped_at, ended_at) DESC, id
    LIMIT ${STOPPED_SPACES_SHOWN}
  `;
}
