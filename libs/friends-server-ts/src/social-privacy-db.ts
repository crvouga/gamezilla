import {
  DEFAULT_SOCIAL_PRIVACY,
  type FriendRequestPolicy,
  type LocationVisibilityLevel,
  microsToCoords,
  type SocialPrivacySettings,
  type SpaceInvitePolicy,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

type QueryDb = QueryCtx['db'];

type PrivacyRow = {
  readonly account_private: boolean | number | null;
  readonly profile_visibility: string | null;
  readonly location_visibility: string | null;
  readonly activity_visibility: string | null;
  readonly friends_visibility: string | null;
  readonly matches_visibility: string | null;
  readonly stats_visibility: string | null;
  readonly presence_visibility: string | null;
  readonly friend_requests_policy: string | null;
  readonly space_invites_policy: string | null;
  readonly discoverable_in_search: boolean | number | null;
  readonly discoverable_in_recommendations: boolean | number | null;
};

function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return fallback;
}

function asVisibility(
  value: unknown,
  fallback: VisibilityLevel
): VisibilityLevel {
  if (value === 'everyone' || value === 'friends' || value === 'nobody')
    return value;
  return fallback;
}

function asLocationVis(
  value: unknown,
  fallback: LocationVisibilityLevel
): LocationVisibilityLevel {
  if (
    value === 'city' ||
    value === 'region' ||
    value === 'country' ||
    value === 'nobody'
  ) {
    return value;
  }
  return fallback;
}

function asFriendPolicy(
  value: unknown,
  fallback: FriendRequestPolicy
): FriendRequestPolicy {
  if (
    value === 'everyone' ||
    value === 'friends_of_friends' ||
    value === 'nobody'
  ) {
    return value;
  }
  return fallback;
}

function asSpacePolicy(
  value: unknown,
  fallback: SpaceInvitePolicy
): SpaceInvitePolicy {
  if (value === 'everyone' || value === 'friends' || value === 'nobody')
    return value;
  return fallback;
}

export function privacyFromRow(
  row: Record<string, unknown> | undefined
): SocialPrivacySettings {
  if (row === undefined) return DEFAULT_SOCIAL_PRIVACY;
  return {
    accountPrivate: toBool(
      row['account_private'],
      DEFAULT_SOCIAL_PRIVACY.accountPrivate
    ),
    profileVisibility: asVisibility(
      row['profile_visibility'],
      DEFAULT_SOCIAL_PRIVACY.profileVisibility
    ),
    locationVisibility: asLocationVis(
      row['location_visibility'],
      DEFAULT_SOCIAL_PRIVACY.locationVisibility
    ),
    activityVisibility: asVisibility(
      row['activity_visibility'],
      DEFAULT_SOCIAL_PRIVACY.activityVisibility
    ),
    friendsVisibility: asVisibility(
      row['friends_visibility'],
      DEFAULT_SOCIAL_PRIVACY.friendsVisibility
    ),
    matchesVisibility: asVisibility(
      row['matches_visibility'],
      DEFAULT_SOCIAL_PRIVACY.matchesVisibility
    ),
    statsVisibility: asVisibility(
      row['stats_visibility'],
      DEFAULT_SOCIAL_PRIVACY.statsVisibility
    ),
    presenceVisibility: asVisibility(
      row['presence_visibility'],
      DEFAULT_SOCIAL_PRIVACY.presenceVisibility
    ),
    friendRequestsPolicy: asFriendPolicy(
      row['friend_requests_policy'],
      DEFAULT_SOCIAL_PRIVACY.friendRequestsPolicy
    ),
    spaceInvitesPolicy: asSpacePolicy(
      row['space_invites_policy'],
      DEFAULT_SOCIAL_PRIVACY.spaceInvitesPolicy
    ),
    discoverableInSearch: toBool(
      row['discoverable_in_search'],
      DEFAULT_SOCIAL_PRIVACY.discoverableInSearch
    ),
    discoverableInRecommendations: toBool(
      row['discoverable_in_recommendations'],
      DEFAULT_SOCIAL_PRIVACY.discoverableInRecommendations
    ),
  };
}

export async function loadPrivacySettings(
  db: QueryDb,
  ownerId: string
): Promise<SocialPrivacySettings> {
  const rows = await db.query(sql<PrivacyRow>`
    SELECT
      account_private, profile_visibility, location_visibility,
      activity_visibility, friends_visibility, matches_visibility,
      stats_visibility, presence_visibility, friend_requests_policy,
      space_invites_policy, discoverable_in_search,
      discoverable_in_recommendations
    FROM profile_privacy_settings
    WHERE owner_id = ${ownerId} AND deleted_at IS NULL
    LIMIT 1
  `);
  return privacyFromRow(rows[0]);
}

export async function isBlockedEitherWay(
  db: QueryDb,
  userA: string,
  userB: string
): Promise<boolean> {
  if (userA === userB) return false;
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_blocks
    WHERE deleted_at IS NULL AND blocker_id = ${userA} AND blocked_id = ${userB}
    UNION ALL
    SELECT id FROM friends_blocks
    WHERE deleted_at IS NULL AND blocker_id = ${userB} AND blocked_id = ${userA}
    LIMIT 1
  `);
  return rows.length > 0;
}

export async function viewerRelation(
  db: QueryDb,
  viewerId: string,
  targetId: string
): Promise<'self' | 'friend' | 'other'> {
  if (viewerId === targetId) return 'self';
  const [low, high] =
    viewerId < targetId ? [viewerId, targetId] : [targetId, viewerId];
  const rows = await db.query(sql<{ readonly id: string }>`
    SELECT id FROM friends_friendships
    WHERE user_low = ${low} AND user_high = ${high} AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows.length > 0 ? 'friend' : 'other';
}

export function parseStringList(raw: unknown): readonly string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is string => typeof item === 'string'
        );
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function haversineKm(
  latA: number | null,
  lngA: number | null,
  latB: number | null,
  lngB: number | null
): number | null {
  if (latA === null || lngA === null || latB === null || lngB === null) {
    return null;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(microsToCoords(latB) - microsToCoords(latA));
  const dLng = toRad(microsToCoords(lngB) - microsToCoords(lngA));
  const rLatA = toRad(microsToCoords(latA));
  const rLatB = toRad(microsToCoords(latB));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLatA) * Math.cos(rLatB) * Math.sin(dLng / 2) ** 2;
  const earthRadiusKm = 6371;
  return Math.round(2 * earthRadiusKm * Math.asin(Math.sqrt(a)));
}
