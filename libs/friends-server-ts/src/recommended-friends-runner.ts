import {
  type FriendRecommendationReason,
  type RecommendedFriend,
  recommendedFriends,
} from '@libs/friends-shared-ts/recommended-friends-query';
import {
  formatVisibleLocation,
  type LocationVisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import sql, { type SqlFragment } from '@pkgs/sql-root-shared-ts/sql';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { isMissingRelation } from './missing-relation';
import { haversineKm, parseStringList } from './social-privacy-db';

type ViewerSignal = {
  readonly city: string | null;
  readonly region: string | null;
  readonly country: string | null;
  readonly latitudeMicros: number | null;
  readonly longitudeMicros: number | null;
  readonly favoriteGames: ReadonlySet<string>;
  readonly interests: ReadonlySet<string>;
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

function scoreLocationSignals(
  row: Record<string, unknown>,
  viewer: ViewerSignal,
  distanceKm: number | null,
  acc: ScoreAccum
): void {
  const city = strOrNull(row['city']);
  const region = strOrNull(row['region']);
  const country = strOrNull(row['country']);
  if (distanceKm !== null && distanceKm <= 50) {
    acc.score += distanceKm <= 15 ? 35 : 22;
    acc.reasons.push({ code: 'nearby', count: distanceKm });
    return;
  }
  if (sameText(viewer.city, city) && city !== null) {
    acc.score += 28;
    acc.reasons.push({ code: 'same_city', label: city });
    return;
  }
  if (sameText(viewer.region, region) && region !== null) {
    acc.score += 14;
    acc.reasons.push({ code: 'same_region', label: region });
    return;
  }
  if (sameText(viewer.country, country) && country !== null) {
    acc.score += 6;
    acc.reasons.push({ code: 'same_country', label: country });
  }
}

function scoreInterestSignals(
  row: Record<string, unknown>,
  viewer: ViewerSignal,
  acc: ScoreAccum
): void {
  const commonGame = parseStringList(row['favorite_games']).find((g) =>
    viewer.favoriteGames.has(g)
  );
  if (commonGame !== undefined) {
    acc.score += 12;
    acc.reasons.push({ code: 'shared_game', label: commonGame });
  }
  const commonInterest = parseStringList(row['interests']).find((i) =>
    viewer.interests.has(i)
  );
  if (commonInterest !== undefined) {
    acc.score += 8;
    acc.reasons.push({ code: 'shared_interest', label: commonInterest });
  }
  const playStyle = strOrNull(row['play_style']);
  if (viewer.playStyle !== null && playStyle === viewer.playStyle) {
    acc.score += 6;
    acc.reasons.push({ code: 'same_play_style', label: playStyle });
  }
}

function scoreCandidate(
  row: Record<string, unknown>,
  viewer: ViewerSignal
): RecommendedFriend | null {
  const mutual = Number(row['mutual_count'] ?? 0);
  if (row['friend_requests_policy'] === 'friends_of_friends' && mutual === 0) {
    return null;
  }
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
  scoreInterestSignals(row, viewer, acc);
  const locationLabel = formatVisibleLocation(
    {
      city: strOrNull(row['city']),
      region: strOrNull(row['region']),
      country: strOrNull(row['country']),
    },
    locVis
  );
  return {
    userId: String(row['id'] ?? ''),
    username: strOrNull(row['username']),
    displayName: strOrNull(row['display_name']),
    avatarConfig: row['avatar_config'] ?? null,
    bio: strOrNull(row['bio']),
    locationLabel,
    distanceKm,
    mutualFriendsCount: mutual,
    score: Math.max(acc.score, 1),
    reasons: acc.reasons.slice(0, 4),
  };
}

function sharedMatchCount(viewerId: string): SqlFragment {
  return sql`(SELECT COUNT(*) FROM chess_multiplayer_games AS g
    WHERE g.deleted_at IS NULL
      AND (g.white_id = ${viewerId} OR g.black_id = ${viewerId} OR g.red_id = ${viewerId} OR g.blue_id = ${viewerId})
      AND (g.white_id = p.id OR g.black_id = p.id OR g.red_id = p.id OR g.blue_id = p.id))`;
}

function queryCandidates(
  db: QueryCtx['db'],
  viewerId: string,
  sharedMatches: SqlFragment
) {
  return db.query(sql`
    SELECT
      p.id, p.username, p.avatar_config,
      d.display_name, d.bio, d.city, d.region, d.country, d.timezone,
      d.latitude_micros, d.longitude_micros, d.favorite_games, d.interests, d.play_style,
      ps.location_visibility, ps.friend_requests_policy,
      (SELECT COUNT(*) FROM friends_friendships AS f1
        INNER JOIN friends_friendships AS f2
          ON (CASE WHEN f1.user_low = ${viewerId} THEN f1.user_high ELSE f1.user_low END)
           = (CASE WHEN f2.user_low = p.id THEN f2.user_high ELSE f2.user_low END)
        WHERE (f1.user_low = ${viewerId} OR f1.user_high = ${viewerId})
          AND (f2.user_low = p.id OR f2.user_high = p.id)
          AND f1.deleted_at IS NULL AND f2.deleted_at IS NULL) AS mutual_count,
      (SELECT COUNT(*) FROM spaces_users AS su1
        INNER JOIN spaces_users AS su2 ON su1.space_id = su2.space_id
        WHERE su1.user_id = ${viewerId} AND su2.user_id = p.id
          AND su1.deleted_at IS NULL AND su2.deleted_at IS NULL) AS shared_spaces,
      ${sharedMatches} AS shared_matches
    FROM profile AS p
    LEFT JOIN profile_details AS d ON d.owner_id = p.id AND d.deleted_at IS NULL
    LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = p.id AND ps.deleted_at IS NULL
    WHERE p.id <> ${viewerId} AND p.deleted_at IS NULL AND p.username_norm <> ''
      AND COALESCE(ps.discoverable_in_recommendations, TRUE) = TRUE
      AND COALESCE(ps.friend_requests_policy, 'everyone') <> 'nobody'
      AND NOT EXISTS (SELECT 1 FROM friends_friendships AS ff WHERE ff.deleted_at IS NULL AND (
        (ff.user_low = ${viewerId} AND ff.user_high = p.id) OR (ff.user_low = p.id AND ff.user_high = ${viewerId})))
      AND NOT EXISTS (SELECT 1 FROM friends_requests AS fr WHERE fr.deleted_at IS NULL AND fr.status = 'pending' AND (
        (fr.from_user_id = ${viewerId} AND fr.to_user_id = p.id) OR (fr.from_user_id = p.id AND fr.to_user_id = ${viewerId})))
      AND NOT EXISTS (SELECT 1 FROM friends_blocks AS fb WHERE fb.deleted_at IS NULL AND (
        (fb.blocker_id = ${viewerId} AND fb.blocked_id = p.id) OR (fb.blocker_id = p.id AND fb.blocked_id = ${viewerId})))
    LIMIT 60
  `);
}

async function loadCandidates(db: QueryCtx['db'], viewerId: string) {
  try {
    return await queryCandidates(db, viewerId, sharedMatchCount(viewerId));
  } catch (err) {
    if (!isMissingRelation(err)) throw err;
    return queryCandidates(db, viewerId, sql`0`);
  }
}

function buildViewerSignal(
  v: Record<string, unknown> | undefined
): ViewerSignal {
  return {
    city: strOrNull(v?.['city']),
    region: strOrNull(v?.['region']),
    country: strOrNull(v?.['country']),
    latitudeMicros: numOrNull(v?.['latitude_micros']),
    longitudeMicros: numOrNull(v?.['longitude_micros']),
    favoriteGames: new Set(parseStringList(v?.['favorite_games'])),
    interests: new Set(parseStringList(v?.['interests'])),
    playStyle: strOrNull(v?.['play_style']),
  };
}

export const recommendedFriendsRunner = implementQuery(recommendedFriends, {
  authorize: async (ctx) => ctx.env.actorId.length > 0,
  async run({ db, env }, { limit }) {
    const viewerId = env.actorId;
    const [viewerRows, candidates] = await Promise.all([
      db.query(sql`
        SELECT city, region, country, latitude_micros, longitude_micros,
          favorite_games, interests, play_style
        FROM profile_details WHERE owner_id = ${viewerId} AND deleted_at IS NULL LIMIT 1
      `),
      loadCandidates(db, viewerId),
    ]);
    const viewer = buildViewerSignal(viewerRows[0]);
    const scored = candidates
      .map((row) => scoreCandidate(row, viewer))
      .filter((item): item is RecommendedFriend => item !== null)
      .sort(
        (a, b) =>
          b.score - a.score || b.mutualFriendsCount - a.mutualFriendsCount
      )
      .slice(0, limit);
    return { recommendations: scored };
  },
});
