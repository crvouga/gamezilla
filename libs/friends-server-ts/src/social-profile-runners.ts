import { writtenText } from '@libs/moderation-shared-ts/user-written';
import {
  type PersonScope,
  readPersonScope,
} from '@libs/permissions-shared-ts/access-scope';
import { decideGrantsForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  type UserProfileViewResult,
  userProfileView,
} from '@libs/profile-shared-ts/social-result-queries';
import {
  formatVisibleLocation,
  type PlayStyle,
  type SocialPrivacySettings,
} from '@libs/profile-shared-ts/social-types';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  wireCount,
  wireInstant,
} from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { rowsOrEmpty } from './missing-relation';
import { haversineKm, privacyFromRow } from './social-privacy-db';

type QueryDb = QueryCtx['db'];

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asPlayStyle(raw: unknown): PlayStyle | null {
  if (
    raw === 'casual' ||
    raw === 'competitive' ||
    raw === 'social' ||
    raw === 'learner'
  ) {
    return raw;
  }
  return null;
}

function loadProfileViewRow(db: QueryDb, viewerId: string, userId: string) {
  // A missing or deleted profile must not hide its independently stored details or privacy.
  return db.query(sql`
    SELECT p.username, p.created_at,
      d.city, d.region, d.country, d.latitude_micros, d.longitude_micros, d.play_style,
      vd.latitude_micros AS viewer_latitude_micros,
      vd.longitude_micros AS viewer_longitude_micros,
      ps.account_private, ps.profile_visibility, ps.location_visibility,
      ps.activity_visibility, ps.friends_visibility, ps.matches_visibility,
      ps.stats_visibility, ps.presence_visibility, ps.friend_requests_policy,
      ps.space_invites_policy, ps.discoverable_in_search, ps.discoverable_in_recommendations
    FROM (SELECT 1 AS anchor) AS anchor
    LEFT JOIN profile AS p ON p.id = ${userId} AND p.deleted_at IS NULL
    LEFT JOIN profile_details AS d ON d.owner_id = ${userId} AND d.deleted_at IS NULL
    LEFT JOIN profile_details AS vd
      ON vd.owner_id = ${viewerId} AND vd.owner_id <> ${userId} AND vd.deleted_at IS NULL
    LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = ${userId} AND ps.deleted_at IS NULL
    LIMIT 1
  `);
}

async function countMutualFriends(
  db: QueryDb,
  viewerId: string,
  targetId: string
): Promise<number> {
  if (viewerId === targetId) return 0;
  const rows = await db.query(sql`
    WITH viewer_friends AS (
      SELECT user_high AS fid
      FROM friends_friendships
      WHERE user_low = ${viewerId} AND deleted_at IS NULL
      UNION ALL
      SELECT user_low AS fid
      FROM friends_friendships
      WHERE user_high = ${viewerId} AND deleted_at IS NULL
    ),
    target_friends AS (
      SELECT user_high AS fid
      FROM friends_friendships
      WHERE user_low = ${targetId} AND deleted_at IS NULL
      UNION ALL
      SELECT user_low AS fid
      FROM friends_friendships
      WHERE user_high = ${targetId} AND deleted_at IS NULL
    )
    SELECT COUNT(*) AS cnt
    FROM viewer_friends AS v
    INNER JOIN target_friends AS t ON v.fid = t.fid
  `);
  return wireCount(rows[0]?.['cnt'] ?? 0);
}

async function loadCounts(db: QueryDb, userId: string) {
  const [friendRows, matchRows] = await Promise.all([
    db.query(sql`
      WITH user_friends AS (
        SELECT id FROM friends_friendships
        WHERE user_low = ${userId} AND deleted_at IS NULL
        UNION ALL
        SELECT id FROM friends_friendships
        WHERE user_high = ${userId} AND deleted_at IS NULL
      )
      SELECT COUNT(*) AS cnt FROM user_friends
    `),
    rowsOrEmpty(
      db,
      sql`
        WITH user_games AS (
          SELECT id, outcome, white_id, black_id, red_id, blue_id
          FROM chess_multiplayer_games
          WHERE white_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
          UNION
          SELECT id, outcome, white_id, black_id, red_id, blue_id
          FROM chess_multiplayer_games
          WHERE black_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
          UNION
          SELECT id, outcome, white_id, black_id, red_id, blue_id
          FROM chess_multiplayer_games
          WHERE red_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
          UNION
          SELECT id, outcome, white_id, black_id, red_id, blue_id
          FROM chess_multiplayer_games
          WHERE blue_id = ${userId} AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
        )
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN (outcome = 'white' AND white_id = ${userId})
            OR (outcome = 'black' AND black_id = ${userId})
            OR (outcome = 'red' AND red_id = ${userId})
            OR (outcome = 'blue' AND blue_id = ${userId}) THEN 1 ELSE 0 END) AS wins
        FROM user_games
      `
    ),
  ]);
  return {
    friendsCount: wireCount(friendRows[0]?.['cnt'] ?? 0),
    matchesCount: wireCount(matchRows[0]?.['total'] ?? 0),
    winsCount: wireCount(matchRows[0]?.['wins'] ?? 0),
  };
}

const PROFILE_FLAG_KEYS = [
  PERMISSION.profileView,
  PERMISSION.profileViewActivity,
  PERMISSION.profileViewFriends,
  PERMISSION.profileViewMatches,
  PERMISSION.profileViewStats,
  PERMISSION.profileViewPresence,
  PERMISSION.friendsSendRequest,
  PERMISSION.spacesInviteUser,
] as const;

type ProfileFlags = {
  readonly canViewProfile: boolean;
  readonly canViewActivity: boolean;
  readonly canViewFriends: boolean;
  readonly canViewMatches: boolean;
  readonly canViewStats: boolean;
  readonly canViewPresence: boolean;
  readonly canSendFriendRequest: boolean;
  readonly canInviteToSpace: boolean;
};

async function decideProfileFlags(
  ctx: Pick<QueryCtx, 'db' | 'env'>,
  person: PersonScope
): Promise<ProfileFlags> {
  const nowMs = ctx.env.now().getTime();
  const allowed: ReadonlySet<string> = new Set(
    await decideGrantsForActor(ctx.db, {
      identity: ctx.env,
      keys: PROFILE_FLAG_KEYS,
      nowMs,
      clientAtMs: nowMs,
      scope: { person },
    })
  );
  return {
    canViewProfile: allowed.has(PERMISSION.profileView),
    canViewActivity: allowed.has(PERMISSION.profileViewActivity),
    canViewFriends: allowed.has(PERMISSION.profileViewFriends),
    canViewMatches: allowed.has(PERMISSION.profileViewMatches),
    canViewStats: allowed.has(PERMISSION.profileViewStats),
    canViewPresence: allowed.has(PERMISSION.profileViewPresence),
    canSendFriendRequest: allowed.has(PERMISSION.friendsSendRequest),
    canInviteToSpace: allowed.has(PERMISSION.spacesInviteUser),
  };
}

type PublicProfileFields = {
  readonly playStyle: PlayStyle | null;
};

function extractPublicDetails(
  canViewProfile: boolean,
  det: Record<string, unknown> | undefined
): PublicProfileFields {
  if (!canViewProfile) return { playStyle: null };
  return {
    playStyle: asPlayStyle(det?.['play_style']),
  };
}

function computeDistanceAndLocation(args: {
  readonly canViewProfile: boolean;
  readonly relation: 'self' | 'friend' | 'other';
  readonly privacy: SocialPrivacySettings;
  readonly row: Record<string, unknown> | undefined;
}) {
  if (!args.canViewProfile) return { locationLabel: null, distanceKm: null };
  const locVis =
    args.relation === 'self' ? 'city' : args.privacy.locationVisibility;
  const locationLabel = formatVisibleLocation(
    {
      city: strOrNull(args.row?.['city']),
      region: strOrNull(args.row?.['region']),
      country: strOrNull(args.row?.['country']),
    },
    locVis
  );
  const showDist =
    args.privacy.locationVisibility !== 'nobody' && args.relation !== 'self';
  const distanceKm = showDist
    ? haversineKm(
        numOrNull(args.row?.['viewer_latitude_micros']),
        numOrNull(args.row?.['viewer_longitude_micros']),
        numOrNull(args.row?.['latitude_micros']),
        numOrNull(args.row?.['longitude_micros'])
      )
    : null;
  return {
    locationLabel: writtenText('placeName', locationLabel),
    distanceKm,
  };
}

function buildProfileView(args: {
  readonly userId: string;
  readonly relation: 'self' | 'friend' | 'other';
  readonly blocked: boolean;
  readonly flags: ProfileFlags;
  readonly privacy: SocialPrivacySettings;
  readonly row: Record<string, unknown> | undefined;
  readonly counts: {
    readonly friendsCount: number;
    readonly matchesCount: number;
    readonly winsCount: number;
  };
  readonly mutual: number;
}): UserProfileViewResult {
  const { flags } = args;
  const pub = extractPublicDetails(flags.canViewProfile, args.row);
  const loc = computeDistanceAndLocation({
    canViewProfile: flags.canViewProfile,
    relation: args.relation,
    privacy: args.privacy,
    row: args.row,
  });
  const createdAt = args.row?.['created_at'];
  return {
    userId: args.userId,
    username: writtenText('username', args.row?.['username']),
    ...pub,
    ...loc,
    joinedAt:
      createdAt !== null && createdAt !== undefined
        ? wireInstant(createdAt)
        : null,
    friendsCount: flags.canViewFriends ? args.counts.friendsCount : null,
    mutualFriendsCount: args.blocked ? 0 : args.mutual,
    matchesCount:
      flags.canViewMatches || flags.canViewStats
        ? args.counts.matchesCount
        : null,
    winsCount: flags.canViewStats ? args.counts.winsCount : null,
    isPrivateAccount: args.privacy.accountPrivate,
    ...flags,
  };
}

export const userProfileViewRunner = implementQuery(userProfileView, {
  async run({ db, env }, { userId }) {
    const viewerId = env.actorId;
    const [[row], counts, mutual, person] = await Promise.all([
      loadProfileViewRow(db, viewerId, userId),
      loadCounts(db, userId),
      countMutualFriends(db, viewerId, userId),
      readPersonScope(db, { viewerId, targetId: userId }),
    ]);
    return buildProfileView({
      userId,
      relation: person.relation === 'blocked' ? 'other' : person.relation,
      blocked: person.relation === 'blocked',
      flags: await decideProfileFlags({ db, env }, person),
      privacy: privacyFromRow(row),
      row,
      counts,
      mutual,
    });
  },
});
