import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export function friendIdsForMemberSql(
  memberId: string
): Sql<{ readonly friend_id: string }> {
  return sql<{ readonly friend_id: string }>`
    SELECT f.user_high AS friend_id
    FROM friends_friendships AS f
    WHERE f.deleted_at IS NULL AND f.user_low = ${memberId}
    UNION
    SELECT f.user_low AS friend_id
    FROM friends_friendships AS f
    WHERE f.deleted_at IS NULL AND f.user_high = ${memberId}
  `;
}

export function friendIdsForMemberIncludingTombstonesSql(
  memberId: string
): Sql<{ readonly friend_id: string }> {
  return sql<{ readonly friend_id: string }>`
    SELECT f.user_high AS friend_id
    FROM friends_friendships AS f
    WHERE f.user_low = ${memberId}
    UNION
    SELECT f.user_low AS friend_id
    FROM friends_friendships AS f
    WHERE f.user_high = ${memberId}
  `;
}

export function actorVisibleSpaceIdsSql(
  actorId: string
): Sql<{ readonly id: string }> {
  const friendIds = friendIdsForMemberIncludingTombstonesSql(actorId);
  return sql<{ readonly id: string }>`
    SELECT id FROM spaces WHERE host_member_id = ${actorId}
    UNION
    SELECT id FROM spaces WHERE host_account_id = ${actorId}
    UNION
    SELECT space_id AS id FROM spaces_users WHERE user_id = ${actorId}
    UNION
    SELECT s.id FROM spaces AS s INNER JOIN (${friendIds}) AS fa ON s.host_account_id = fa.friend_id
    UNION
    SELECT s.id FROM spaces AS s INNER JOIN (${friendIds}) AS fm ON s.host_member_id = fm.friend_id
    UNION
    SELECT su.space_id AS id FROM spaces_users AS su INNER JOIN (${friendIds}) AS fu ON su.user_id = fu.friend_id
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

export function actorVisibleLiveSpaceIdsSql(
  actorId: string
): Sql<{ readonly id: string }> {
  const friendIds = friendIdsForMemberSql(actorId);
  return sql<{ readonly id: string }>`
    SELECT id FROM spaces WHERE ended_at IS NULL AND deleted_at IS NULL AND host_member_id = ${actorId}
    UNION
    SELECT id FROM spaces WHERE ended_at IS NULL AND deleted_at IS NULL AND host_account_id = ${actorId}
    UNION
    SELECT s.id FROM spaces AS s
    INNER JOIN spaces_users AS su ON su.space_id = s.id
    WHERE s.ended_at IS NULL AND s.deleted_at IS NULL AND su.user_id = ${actorId} AND su.deleted_at IS NULL
    UNION
    SELECT s.id FROM spaces AS s INNER JOIN (${friendIds}) AS fa ON s.host_account_id = fa.friend_id
    WHERE s.ended_at IS NULL AND s.deleted_at IS NULL
    UNION
    SELECT s.id FROM spaces AS s INNER JOIN (${friendIds}) AS fm ON s.host_member_id = fm.friend_id
    WHERE s.ended_at IS NULL AND s.deleted_at IS NULL
    UNION
    SELECT s.id FROM spaces AS s
    INNER JOIN spaces_users AS su ON su.space_id = s.id
    INNER JOIN (${friendIds}) AS fu ON su.user_id = fu.friend_id
    WHERE s.ended_at IS NULL AND s.deleted_at IS NULL AND su.deleted_at IS NULL AND su.joined = ${true}
  `;
}

export function actorVisibleLiveSpacesPredicateSql(
  actorId: string
): Sql<Record<string, unknown>> {
  return sql<Record<string, unknown>>`
    id IN (${actorVisibleLiveSpaceIdsSql(actorId)})
  `;
}
