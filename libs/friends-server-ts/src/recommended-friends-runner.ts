import {
  type FriendRecommendationReason,
  type RecommendedFriend,
  recommendedFriends,
} from '@libs/friends-shared-ts/recommended-friends-query';
import { writtenText } from '@libs/moderation-shared-ts/user-written';
import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import { scopedDeciderForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { LocationVisibilityLevel } from '@libs/profile-shared-ts/social-types';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { isMissingRelation } from './missing-relation';
import { haversineKm } from './social-privacy-db';

type ViewerSignal = {
  readonly city: string | null;
  readonly region: string | null;
  readonly country: string | null;
  readonly latitudeMicros: number | null;
  readonly longitudeMicros: number | null;
  readonly playStyle: string | null;
};

type ScoreAccum = {
  score: number;
  readonly reasons: FriendRecommendationReason[];
};

function asLocVis(raw: string | null): LocationVisibilityLevel {
  if (raw === 'region' || raw === 'country' || raw === 'nobody') return raw;
  return 'city';
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function scoreSocialSignals(
  row: Record<string, unknown>,
  acc: ScoreAccum
): void {
  const mutual = Number(row['mutual_count'] ?? 0);
  if (mutual > 0) {
    acc.score += Math.min(mutual, 5) * 30;
    acc.reasons.push({ code: 'mutual_friends', count: mutual });
  }
  const sharedMatches = Number(row['shared_matches'] ?? 0);
  if (sharedMatches > 0) {
    acc.score += Math.min(sharedMatches, 4) * 25;
    acc.reasons.push({ code: 'played_together', count: sharedMatches });
  }
  const sharedSpaces = Number(row['shared_spaces'] ?? 0);
  if (sharedSpaces > 0) {
    acc.score += Math.min(sharedSpaces, 3) * 20;
    acc.reasons.push({ code: 'shared_space', count: sharedSpaces });
  }
}

function sameText(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
}

const PLACE_MATCHES = [
  { field: 'city', score: 28, code: 'same_city' },
  { field: 'region', score: 14, code: 'same_region' },
  { field: 'country', score: 6, code: 'same_country' },
] as const;

function scorePlaceMatch(
  row: Record<string, unknown>,
  viewer: ViewerSignal,
  acc: ScoreAccum
): void {
  for (const { field, score, code } of PLACE_MATCHES) {
    const place = strOrNull(row[field]);
    if (place === null || !sameText(viewer[field], place)) continue;
    acc.score += score;
    const label = writtenText('placeName', place) ?? undefined;
    acc.reasons.push({ code, label });
    return;
  }
}

function scoreLocationSignals(
  row: Record<string, unknown>,
  viewer: ViewerSignal,
  distanceKm: number | null,
  acc: ScoreAccum
): void {
  if (distanceKm !== null && distanceKm <= 50) {
    acc.score += distanceKm <= 15 ? 35 : 22;
    acc.reasons.push({ code: 'nearby', count: distanceKm });
    return;
  }
  scorePlaceMatch(row, viewer, acc);
}

function scorePlayStyle(
  row: Record<string, unknown>,
  viewer: ViewerSignal,
  acc: ScoreAccum
): void {
  const playStyle = strOrNull(row['play_style']);
  if (viewer.playStyle !== null && playStyle === viewer.playStyle) {
    acc.score += 6;
    acc.reasons.push({ code: 'same_play_style' });
  }
}

function candidateScope(row: Record<string, unknown>): AccessScope {
  const takes = row['friend_requests_policy'];
  return {
    person: {
      relation: 'other',
      friendInCommon: Number(row['mutual_count'] ?? 0) > 0,
      friendRequestsFrom:
        takes === 'friends_of_friends' || takes === 'nobody'
          ? takes
          : 'everyone',
    },
  };
}

function scoreCandidate(
  row: Record<string, unknown>,
  viewer: ViewerSignal
): RecommendedFriend {
  const mutual = Number(row['mutual_count'] ?? 0);
  const locVis = asLocVis(strOrNull(row['location_visibility']));
  const distanceKm =
    locVis === 'nobody'
      ? null
      : haversineKm(
          viewer.latitudeMicros,
          viewer.longitudeMicros,
          numOrNull(row['latitude_micros']),
          numOrNull(row['longitude_micros'])
        );
  const acc: ScoreAccum = { score: 0, reasons: [] };
  scoreSocialSignals(row, acc);
  scoreLocationSignals(row, viewer, distanceKm, acc);
  scorePlayStyle(row, viewer, acc);
  return {
    userId: String(row['id'] ?? ''),
    username: writtenText('username', row['username']),
    avatarConfig: row['avatar_config'] ?? null,
    distanceKm,
    mutualFriendsCount: mutual,
    score: Math.max(acc.score, 1),
    reasons: acc.reasons.slice(0, 4),
  };
}

function candidatePoolCtes(viewerId: string) {
  return sql`
    viewer_friends AS (
      SELECT user_high AS friend_id
      FROM friends_friendships
      WHERE deleted_at IS NULL AND user_low = ${viewerId}
      UNION
      SELECT user_low AS friend_id
      FROM friends_friendships
      WHERE deleted_at IS NULL AND user_high = ${viewerId}
    ),
    excluded_users AS (
      SELECT friend_id AS user_id
      FROM viewer_friends
      UNION
      SELECT blocked_id AS user_id
      FROM friends_blocks
      WHERE deleted_at IS NULL AND blocker_id = ${viewerId}
      UNION
      SELECT blocker_id AS user_id
      FROM friends_blocks
      WHERE deleted_at IS NULL AND blocked_id = ${viewerId}
      UNION
      SELECT to_user_id AS user_id
      FROM friends_requests
      WHERE deleted_at IS NULL AND status = 'pending' AND from_user_id = ${viewerId}
      UNION
      SELECT from_user_id AS user_id
      FROM friends_requests
      WHERE deleted_at IS NULL AND status = 'pending' AND to_user_id = ${viewerId}
    ),
    candidate_profiles AS (
      SELECT
        p.id, p.username, p.avatar_config,
        ps.location_visibility, ps.friend_requests_policy
      FROM profile AS p
      LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = p.id AND ps.deleted_at IS NULL
      WHERE p.id <> ${viewerId} AND p.deleted_at IS NULL AND p.username_norm > ''
        AND COALESCE(ps.discoverable_in_recommendations, ${true}) = ${true}
        AND NOT EXISTS (
          SELECT 1 FROM excluded_users AS eu WHERE eu.user_id = p.id
        )
      LIMIT 60
    )
  `;
}

function candidateSignalCtes(viewerId: string) {
  return sql`
    mutual_counts AS (
      SELECT candidate_id, COUNT(*) AS mutual_count
      FROM (
        SELECT f.user_high AS candidate_id
        FROM friends_friendships AS f
        INNER JOIN viewer_friends AS vf ON vf.friend_id = f.user_low
        INNER JOIN candidate_profiles AS cp ON cp.id = f.user_high
        WHERE f.deleted_at IS NULL
        UNION ALL
        SELECT f.user_low AS candidate_id
        FROM friends_friendships AS f
        INNER JOIN viewer_friends AS vf ON vf.friend_id = f.user_high
        INNER JOIN candidate_profiles AS cp ON cp.id = f.user_low
        WHERE f.deleted_at IS NULL
      ) AS fof
      GROUP BY candidate_id
    ),
    shared_space_counts AS (
      SELECT su2.user_id AS candidate_id, COUNT(*) AS shared_spaces
      FROM spaces_users AS su1
      INNER JOIN spaces_users AS su2 ON su2.space_id = su1.space_id
      INNER JOIN candidate_profiles AS cp ON cp.id = su2.user_id
      WHERE su1.user_id = ${viewerId} AND su1.deleted_at IS NULL AND su2.deleted_at IS NULL
      GROUP BY su2.user_id
    )
  `;
}

function sharedMatchCtes(viewerId: string) {
  return sql`
    viewer_games AS (
      SELECT id, white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE deleted_at IS NULL AND white_id = ${viewerId}
      UNION
      SELECT id, white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE deleted_at IS NULL AND black_id = ${viewerId}
      UNION
      SELECT id, white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE deleted_at IS NULL AND red_id = ${viewerId}
      UNION
      SELECT id, white_id, black_id, red_id, blue_id FROM chess_multiplayer_games WHERE deleted_at IS NULL AND blue_id = ${viewerId}
    ),
    shared_match_counts AS (
      SELECT participants.user_id AS candidate_id, COUNT(*) AS shared_matches
      FROM (
        SELECT white_id AS user_id FROM viewer_games
        UNION ALL SELECT black_id FROM viewer_games
        UNION ALL SELECT red_id FROM viewer_games
        UNION ALL SELECT blue_id FROM viewer_games
      ) AS participants
      WHERE participants.user_id <> ''
        AND participants.user_id IN (SELECT id FROM candidate_profiles)
      GROUP BY participants.user_id
    )
  `;
}

function queryCandidates(
  db: QueryCtx['db'],
  viewerId: string,
  includeSharedMatches: boolean
) {
  const matchCtes = includeSharedMatches
    ? sharedMatchCtes(viewerId)
    : sql`shared_match_counts AS (
        SELECT id AS candidate_id, 0 AS shared_matches
        FROM candidate_profiles WHERE FALSE
      )`;
  return db.query(sql`
    WITH ${candidatePoolCtes(viewerId)},
    ${candidateSignalCtes(viewerId)},
    ${matchCtes}
    SELECT
      cp.id, cp.username, cp.avatar_config,
      d.city, d.region, d.country,
      d.latitude_micros, d.longitude_micros, d.play_style,
      cp.location_visibility, cp.friend_requests_policy,
      COALESCE(mc.mutual_count, 0) AS mutual_count,
      COALESCE(sc.shared_spaces, 0) AS shared_spaces,
      COALESCE(sm.shared_matches, 0) AS shared_matches,
      vd.city AS viewer_city, vd.region AS viewer_region, vd.country AS viewer_country,
      vd.latitude_micros AS viewer_latitude_micros, vd.longitude_micros AS viewer_longitude_micros,
      vd.play_style AS viewer_play_style
    FROM candidate_profiles AS cp
    LEFT JOIN profile_details AS d ON d.owner_id = cp.id AND d.deleted_at IS NULL
    LEFT JOIN mutual_counts AS mc ON mc.candidate_id = cp.id
    LEFT JOIN shared_space_counts AS sc ON sc.candidate_id = cp.id
    LEFT JOIN shared_match_counts AS sm ON sm.candidate_id = cp.id
    LEFT JOIN profile_details AS vd ON vd.owner_id = ${viewerId} AND vd.deleted_at IS NULL
  `);
}

async function readCandidates(db: QueryCtx['db'], viewerId: string) {
  try {
    return await queryCandidates(db, viewerId, true);
  } catch (error: unknown) {
    if (
      isMissingRelation(error) &&
      String(error).includes('chess_multiplayer_games')
    ) {
      return queryCandidates(db, viewerId, false);
    }
    throw error;
  }
}

function buildViewerSignal(
  v: Record<string, unknown> | undefined
): ViewerSignal {
  return {
    city: strOrNull(v?.['viewer_city']),
    region: strOrNull(v?.['viewer_region']),
    country: strOrNull(v?.['viewer_country']),
    latitudeMicros: numOrNull(v?.['viewer_latitude_micros']),
    longitudeMicros: numOrNull(v?.['viewer_longitude_micros']),
    playStyle: strOrNull(v?.['viewer_play_style']),
  };
}

export const recommendedFriendsRunner = implementQuery(recommendedFriends, {
  async run({ db, env }, { limit }) {
    const nowMs = env.now().getTime();
    const [candidates, decide] = await Promise.all([
      readCandidates(db, env.actorId),
      scopedDeciderForActor(db, { identity: env, nowMs, clientAtMs: nowMs }),
    ]);
    const viewer = buildViewerSignal(candidates[0]);
    const scored = candidates
      .filter(
        (row) =>
          decide(PERMISSION.friendsSendRequest, candidateScope(row)).allowed
      )
      .map((row) => scoreCandidate(row, viewer))
      .sort(
        (a, b) =>
          b.score - a.score || b.mutualFriendsCount - a.mutualFriendsCount
      )
      .slice(0, limit);
    return { recommendations: scored };
  },
});
