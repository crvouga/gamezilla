import type { PersonScope } from '@libs/permissions-shared-ts/access-scope';
import { decideGrantsForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { readPersonScope } from '@libs/permissions-shared-ts/person-scope';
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
import {
  haversineKm,
  isBlockedEitherWay,
  loadPrivacySettings,
  parseStringList,
  viewerRelation,
} from './social-privacy-db';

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
  readonly displayName: string | null;
  readonly bio: string | null;
  readonly timezone: string | null;
  readonly languages: string[];
  readonly favoriteGames: string[];
  readonly interests: string[];
  readonly playStyle: PlayStyle | null;
};

function extractPublicDetails(
  canViewProfile: boolean,
  det: Record<string, unknown> | undefined
): PublicProfileFields {
  if (!canViewProfile) {
    return {
      displayName: null,
      bio: null,
      timezone: null,
      languages: [],
      favoriteGames: [],
      interests: [],
      playStyle: null,
    };
  }
  return {
    displayName: strOrNull(det?.['display_name']),
    bio: strOrNull(det?.['bio']),
    timezone: strOrNull(det?.['timezone']),
    languages: [...parseStringList(det?.['languages'])],
    favoriteGames: [...parseStringList(det?.['favorite_games'])],
    interests: [...parseStringList(det?.['interests'])],
    playStyle: asPlayStyle(det?.['play_style']),
  };
}

function computeDistanceAndLocation(args: {
  readonly canViewProfile: boolean;
  readonly relation: 'self' | 'friend' | 'other';
  readonly privacy: SocialPrivacySettings;
  readonly det: Record<string, unknown> | undefined;
  readonly vDet: Record<string, unknown> | undefined;
}) {
  if (!args.canViewProfile) return { locationLabel: null, distanceKm: null };
  const locVis =
    args.relation === 'self' ? 'city' : args.privacy.locationVisibility;
  const locationLabel = formatVisibleLocation(
    {
      city: strOrNull(args.det?.['city']),
      region: strOrNull(args.det?.['region']),
      country: strOrNull(args.det?.['country']),
    },
    locVis
  );
  const showDist =
    args.privacy.locationVisibility !== 'nobody' && args.relation !== 'self';
  const distanceKm = showDist
    ? haversineKm(
        numOrNull(args.vDet?.['latitude_micros']),
        numOrNull(args.vDet?.['longitude_micros']),
        numOrNull(args.det?.['latitude_micros']),
        numOrNull(args.det?.['longitude_micros'])
      )
    : null;
  return { locationLabel, distanceKm };
}

function buildProfileView(args: {
  readonly userId: string;
  readonly relation: 'self' | 'friend' | 'other';
  readonly blocked: boolean;
  readonly flags: ProfileFlags;
  readonly privacy: SocialPrivacySettings;
  readonly prof: Record<string, unknown> | undefined;
  readonly det: Record<string, unknown> | undefined;
  readonly vDet: Record<string, unknown> | undefined;
  readonly counts: {
    readonly friendsCount: number;
    readonly matchesCount: number;
    readonly winsCount: number;
  };
  readonly mutual: number;
}): UserProfileViewResult {
  const { flags } = args;
  const pub = extractPublicDetails(flags.canViewProfile, args.det);
  const loc = computeDistanceAndLocation({
    canViewProfile: flags.canViewProfile,
    relation: args.relation,
    privacy: args.privacy,
    det: args.det,
    vDet: args.vDet,
  });
  const createdAt = args.prof?.['created_at'];
  return {
    userId: args.userId,
    username: strOrNull(args.prof?.['username']),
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
    const [
      blocked,
      relation,
      privacy,
      profileRows,
      detailRows,
      viewerDetails,
      counts,
      mutual,
      person,
    ] = await Promise.all([
      isBlockedEitherWay(db, viewerId, userId),
      viewerRelation(db, viewerId, userId),
      loadPrivacySettings(db, userId),
      db.query(
        sql`SELECT username, created_at FROM profile WHERE id = ${userId} AND deleted_at IS NULL LIMIT 1`
      ),
      db.query(sql`
        SELECT display_name, bio, city, region, country, timezone,
          latitude_micros, longitude_micros, languages, favorite_games, interests, play_style
        FROM profile_details WHERE owner_id = ${userId} AND deleted_at IS NULL LIMIT 1
      `),
      viewerId === userId
        ? Promise.resolve([])
        : db.query(sql`
            SELECT latitude_micros, longitude_micros
            FROM profile_details WHERE owner_id = ${viewerId} AND deleted_at IS NULL LIMIT 1
          `),
      loadCounts(db, userId),
      countMutualFriends(db, viewerId, userId),
      readPersonScope(db, { viewerId, targetId: userId }),
    ]);
    return buildProfileView({
      userId,
      relation,
      blocked,
      flags: await decideProfileFlags({ db, env }, person),
      privacy,
      prof: profileRows[0],
      det: detailRows[0],
      vDet: viewerDetails[0],
      counts,
      mutual,
    });
  },
});
