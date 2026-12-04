import {
  formatVisibleLocation,
  type LocationVisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import {
  type RecommendedSpace,
  recommendedSpaces,
  type SpaceRecommendationReason,
} from '@libs/spaces-shared-ts/recommended-spaces-query';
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

function queryCandidateSpaces(db: RunnerDb, viewerId: string) {
  return db.query(sql`
    SELECT
      s.id, s.title, s.host_id,
      p.username AS host_username, p.avatar_config AS host_avatar_config,
      d.city AS host_city, d.region AS host_region, d.country AS host_country,
      d.favorite_games AS host_games, ps.location_visibility AS host_loc_vis,
      ps.presence_visibility AS host_presence_vis,
      ps.account_private AS host_account_private,
      (SELECT COUNT(*) FROM friends_friendships AS ff
        WHERE ff.deleted_at IS NULL AND (
          (ff.user_low = ${viewerId} AND ff.user_high = s.host_id)
          OR (ff.user_low = s.host_id AND ff.user_high = ${viewerId})
        )) AS host_is_friend,
      (SELECT COUNT(*) FROM spaces_users AS su
        WHERE su.space_id = s.id AND su.deleted_at IS NULL AND su.joined = TRUE
      ) AS participant_count,
      (SELECT COUNT(*) FROM spaces_users AS su
        INNER JOIN friends_friendships AS ff ON ff.deleted_at IS NULL AND (
          (ff.user_low = ${viewerId} AND ff.user_high = su.user_id)
          OR (ff.user_low = su.user_id AND ff.user_high = ${viewerId})
        )
        WHERE su.space_id = s.id AND su.deleted_at IS NULL AND su.joined = TRUE
      ) AS friends_inside
    FROM spaces AS s
    INNER JOIN profile AS p ON p.id = s.host_id AND p.deleted_at IS NULL
    LEFT JOIN profile_details AS d ON d.owner_id = s.host_id AND d.deleted_at IS NULL
    LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = s.host_id AND ps.deleted_at IS NULL
    WHERE s.ended_at IS NULL AND s.deleted_at IS NULL AND s.host_id <> ${viewerId}
      AND NOT EXISTS (
        SELECT 1 FROM spaces_users AS mine
        WHERE mine.space_id = s.id AND mine.user_id = ${viewerId}
          AND mine.deleted_at IS NULL AND mine.joined = TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM friends_blocks AS fb
        WHERE fb.deleted_at IS NULL AND (
          (fb.blocker_id = ${viewerId} AND fb.blocked_id = s.host_id)
          OR (fb.blocker_id = s.host_id AND fb.blocked_id = ${viewerId})
        )
      )
    ORDER BY s.updated_at DESC
    LIMIT 40
  `);
}

export const recommendedSpacesRunner = implementQuery(recommendedSpaces, {
  authorize: async (ctx) => ctx.env.actorId.length > 0,
  async run({ db, env }, { limit }) {
    const viewerId = env.actorId;
    const [viewerRows, candidates] = await Promise.all([
      db.query(sql`
        SELECT city, favorite_games FROM profile_details
        WHERE owner_id = ${viewerId} AND deleted_at IS NULL LIMIT 1
      `),
      queryCandidateSpaces(db, viewerId),
    ]);
    const v = viewerRows[0];
    const viewerCity = strOrNull(v?.['city']);
    const viewerGames = new Set(parseGames(v?.['favorite_games']));
    const spaces = candidates
      .map((row) => scoreSpace(row, viewerCity, viewerGames))
      .filter((item): item is RecommendedSpace => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
    return { spaces };
  },
});
