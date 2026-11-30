import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export function friendIdsForMemberSql(
  memberId: string
): Sql<{ readonly friend_id: string }> {
  return sql<{ readonly friend_id: string }>`
    SELECT CASE
      WHEN f.user_low = ${memberId} THEN f.user_high
      ELSE f.user_low
    END AS friend_id
    FROM friends_friendships AS f
    WHERE f.deleted_at IS NULL
      AND (f.user_low = ${memberId} OR f.user_high = ${memberId})
  `;
}

export function friendIdsForMemberIncludingTombstonesSql(
  memberId: string
): Sql<{ readonly friend_id: string }> {
  return sql<{ readonly friend_id: string }>`
    SELECT CASE
      WHEN f.user_low = ${memberId} THEN f.user_high
      ELSE f.user_low
    END AS friend_id
    FROM friends_friendships AS f
    WHERE f.user_low = ${memberId} OR f.user_high = ${memberId}
  `;
}

export function actorVisibleSpacesPredicateSql(
  actorId: string
): Sql<Record<string, unknown>> {
  const friendIds = friendIdsForMemberIncludingTombstonesSql(actorId);
  return sql<Record<string, unknown>>`
    host_member_id = ${actorId}
    OR host_account_id = ${actorId}
    OR id IN (
      SELECT space_id FROM spaces_users
      WHERE user_id = ${actorId}
    )
    OR host_account_id IN (SELECT friend_id FROM (${friendIds}))
    OR host_member_id IN (SELECT friend_id FROM (${friendIds}))
    OR id IN (
      SELECT space_id FROM spaces_users
      WHERE user_id IN (SELECT friend_id FROM (${friendIds}))
    )
  `;
}

export function actorVisibleLiveSpacesPredicateSql(
  actorId: string
): Sql<Record<string, unknown>> {
  const friendIds = friendIdsForMemberSql(actorId);
  return sql<Record<string, unknown>>`
    ended_at IS NULL
    AND (
      host_member_id = ${actorId}
      OR host_account_id = ${actorId}
      OR id IN (
        SELECT space_id FROM spaces_users
        WHERE user_id = ${actorId} AND deleted_at IS NULL
      )
      OR host_account_id IN (SELECT friend_id FROM (${friendIds}))
      OR host_member_id IN (SELECT friend_id FROM (${friendIds}))
      OR id IN (
        SELECT space_id FROM spaces_users
        WHERE deleted_at IS NULL
          AND joined = ${true}
          AND user_id IN (SELECT friend_id FROM (${friendIds}))
      )
    )
  `;
}
