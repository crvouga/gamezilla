import type {
  AppLimit,
  AppPolicyKey,
} from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import { isRestrictedInScope } from '@libs/permissions-shared-ts/resource-roles';
import {
  formatVisibleLocation,
  type LocationVisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import {
  type RecommendedSpace,
  recommendedSpaces,
  type SpaceRecommendationReason,
} from '@libs/spaces-shared-ts/recommended-spaces-query';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';

type RunnerDb = {
  readonly query: (
    q: Sql<Record<string, unknown>>
  ) => Promise<readonly Record<string, unknown>[]>;
};

function parseGames(raw: unknown): readonly string[] {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === 'string');
  }
  if (typeof raw !== 'string' || raw.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

function asLocVis(raw: string | null): LocationVisibilityLevel {
  if (raw === 'region' || raw === 'country' || raw === 'nobody') return raw;
  return 'city';
}

function toBool(v: unknown): boolean {
  return v === true || (typeof v === 'number' && v !== 0);
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function numOrZero(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function hostPresenceAllowed(
  row: Record<string, unknown>,
  hostIsFriend: boolean
): boolean {
  const presenceVis = strOrNull(row['host_presence_vis']) ?? 'everyone';
  if (presenceVis === 'nobody') return false;
  const restricted =
    presenceVis === 'friends' || toBool(row['host_account_private']);
  return !restricted || hostIsFriend;
}

function computeSpaceScore(
  row: Record<string, unknown>,
  viewerCity: string | null,
  viewerGames: ReadonlySet<string>
): { readonly score: number; readonly reason: SpaceRecommendationReason } {
  const hostIsFriend = numOrZero(row['host_is_friend']) > 0;
  const friendsInside = numOrZero(row['friends_inside']);
  let score = Math.min(numOrZero(row['participant_count']), 8) * 5;
  let reason: SpaceRecommendationReason = 'active_now';

  if (friendsInside > 0) {
    score += friendsInside * 40;
    reason = 'friends_inside';
  } else if (hostIsFriend) {
    score += 32;
    reason = 'hosted_by_friend';
  }
  const hostCity = strOrNull(row['host_city']);
  if (
    viewerCity !== null &&
    hostCity !== null &&
    viewerCity.toLowerCase() === hostCity.toLowerCase()
  ) {
    score += 20;
    if (reason === 'active_now') reason = 'nearby_host';
  }
  if (parseGames(row['host_games']).some((g) => viewerGames.has(g))) {
    score += 15;
    if (reason === 'active_now') reason = 'shared_games';
  }
  return { score: Math.max(score, 1), reason };
}

function scoreSpace(
  row: Record<string, unknown>,
  viewerCity: string | null,
  viewerGames: ReadonlySet<string>
): RecommendedSpace | null {
  const hostIsFriend = numOrZero(row['host_is_friend']) > 0;
  if (!hostPresenceAllowed(row, hostIsFriend)) return null;
  const { score, reason } = computeSpaceScore(row, viewerCity, viewerGames);
  const hostLocationLabel = formatVisibleLocation(
    {
      city: strOrNull(row['host_city']),
      region: strOrNull(row['host_region']),
      country: strOrNull(row['host_country']),
    },
    asLocVis(strOrNull(row['host_loc_vis']))
  );
  return {
    spaceId: String(row['id'] ?? ''),
    title: String(row['title'] ?? ''),
    hostId: String(row['host_id'] ?? ''),
    hostUsername: strOrNull(row['host_username']),
    hostAvatarConfig: row['host_avatar_config'] ?? null,
    participantCount: numOrZero(row['participant_count']),
    friendsInsideCount: numOrZero(row['friends_inside']),
    hostLocationLabel,
    reason,
    score,
  };
}

function spaceCandidatesCtes(viewerId: string) {
  return sql`
    viewer_friends AS (
      SELECT user_high AS friend_id
      FROM friends_friendships
      WHERE deleted_at IS NULL AND user_low = ${viewerId}
      UNION ALL
      SELECT user_low AS friend_id
      FROM friends_friendships
      WHERE deleted_at IS NULL AND user_high = ${viewerId}
    ),
    blocked_users AS (
      SELECT blocked_id AS user_id
      FROM friends_blocks
      WHERE deleted_at IS NULL AND blocker_id = ${viewerId}
      UNION ALL
      SELECT blocker_id AS user_id
      FROM friends_blocks
      WHERE deleted_at IS NULL AND blocked_id = ${viewerId}
    ),
    candidate_spaces AS (
      SELECT
        s.id, s.title, s.host_id, s.visibility,
        s.host_account_id, s.host_member_id,
        p.username AS host_username, p.avatar_config AS host_avatar_config
      FROM spaces AS s
      INNER JOIN profile AS p ON p.id = s.host_id AND p.deleted_at IS NULL
      WHERE (s.stopped_at IS NULL AND s.ended_at IS NULL) AND s.deleted_at IS NULL AND s.host_id <> ${viewerId}
        AND NOT EXISTS (
          SELECT 1 FROM spaces_users AS mine
          WHERE mine.space_id = s.id AND mine.user_id = ${viewerId}
            AND mine.deleted_at IS NULL AND mine.joined = ${true}
        )
        AND NOT EXISTS (
          SELECT 1 FROM blocked_users AS bu WHERE bu.user_id = s.host_id
        )
      ORDER BY s.updated_at DESC
      LIMIT 40
    ),
    space_stats AS (
      SELECT
        su.space_id,
        COUNT(*) AS participant_count,
        SUM(CASE WHEN vf.friend_id IS NOT NULL THEN 1 ELSE 0 END) AS friends_inside
      FROM spaces_users AS su
      INNER JOIN candidate_spaces AS cs ON cs.id = su.space_id
      LEFT JOIN viewer_friends AS vf ON vf.friend_id = su.user_id
      WHERE su.deleted_at IS NULL AND su.joined = ${true}
      GROUP BY su.space_id
    )
  `;
}

function viewerAdmissionCtes(viewerId: string) {
  return sql`
    host_account_friends AS (
      SELECT cs.id AS space_id
      FROM candidate_spaces AS cs
      INNER JOIN viewer_friends AS af ON af.friend_id = cs.host_account_id
      UNION
      SELECT cs.id AS space_id
      FROM candidate_spaces AS cs
      INNER JOIN viewer_friends AS mf ON mf.friend_id = cs.host_member_id
    ),
    viewer_seats AS (
      SELECT DISTINCT seat.space_id
      FROM spaces_users AS seat
      INNER JOIN candidate_spaces AS cs ON cs.id = seat.space_id
      WHERE seat.user_id = ${viewerId} AND seat.deleted_at IS NULL
    )
  `;
}

function queryCandidateSpaces(db: RunnerDb, viewerId: string) {
  return db.query(sql`
    WITH ${spaceCandidatesCtes(viewerId)}, ${viewerAdmissionCtes(viewerId)}
    SELECT
      cs.id, cs.title, cs.host_id, cs.host_username, cs.host_avatar_config,
      d.city AS host_city, d.region AS host_region, d.country AS host_country,
      d.favorite_games AS host_games, ps.location_visibility AS host_loc_vis,
      ps.presence_visibility AS host_presence_vis,
      ps.account_private AS host_account_private,
      CASE WHEN hvf.friend_id IS NOT NULL THEN 1 ELSE 0 END AS host_is_friend,
      CASE WHEN haf.space_id IS NOT NULL THEN 1 ELSE 0 END AS host_account_is_friend,
      CASE WHEN vs.space_id IS NOT NULL THEN 1 ELSE 0 END AS viewer_listed,
      cs.visibility,
      COALESCE(ss.participant_count, 0) AS participant_count,
      COALESCE(ss.friends_inside, 0) AS friends_inside,
      vd.city AS viewer_city, vd.favorite_games AS viewer_favorite_games
    FROM candidate_spaces AS cs
    LEFT JOIN profile_details AS d ON d.owner_id = cs.host_id AND d.deleted_at IS NULL
    LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = cs.host_id AND ps.deleted_at IS NULL
    LEFT JOIN viewer_friends AS hvf ON hvf.friend_id = cs.host_id
    LEFT JOIN space_stats AS ss ON ss.space_id = cs.id
    LEFT JOIN host_account_friends AS haf ON haf.space_id = cs.id
    LEFT JOIN viewer_seats AS vs ON vs.space_id = cs.id
    LEFT JOIN profile_details AS vd ON vd.owner_id = ${viewerId} AND vd.deleted_at IS NULL
  `);
}

function viewerMayJoin(
  policy: PolicyVersion<AppPolicyKey, AppLimit>,
  row: Record<string, unknown>
): boolean {
  return !isRestrictedInScope({
    policy,
    key: PERMISSION.spacesJoin,
    scope: {
      spacePresence: null,
      spaceAdmission: {
        visibility: strOrNull(row['visibility']) ?? 'private',
        listed: numOrZero(row['viewer_listed']) > 0,
        friendOfHost: numOrZero(row['host_account_is_friend']) > 0,
      },
    },
  });
}

export const recommendedSpacesRunner = implementQuery(recommendedSpaces, {
  singleStatement: true,
  authorize: async (ctx) => ctx.env.actorId.length > 0,
  async run({ db, env }, { limit }) {
    const candidates = await queryCandidateSpaces(db, env.actorId);
    const first = candidates[0];
    const viewerCity = strOrNull(first?.['viewer_city']);
    const viewerGames = new Set(parseGames(first?.['viewer_favorite_games']));
    const policy = policyAt(DEFAULT_PERMISSION_POLICY, env.now().getTime());
    const spaces = candidates
      .filter((row) => viewerMayJoin(policy, row))
      .map((row) => scoreSpace(row, viewerCity, viewerGames))
      .filter((item): item is RecommendedSpace => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
    return { spaces };
  },
});
