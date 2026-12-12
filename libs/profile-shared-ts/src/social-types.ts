import { z } from 'zod';

export const VISIBILITY_LEVELS = ['everyone', 'friends', 'nobody'] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

export const LOCATION_VISIBILITY_LEVELS = [
  'city',
  'region',
  'country',
  'nobody',
] as const;
export type LocationVisibilityLevel =
  (typeof LOCATION_VISIBILITY_LEVELS)[number];

export const FRIEND_REQUEST_POLICIES = [
  'everyone',
  'friends_of_friends',
  'nobody',
] as const;
export type FriendRequestPolicy = (typeof FRIEND_REQUEST_POLICIES)[number];

export const SPACE_INVITE_POLICIES = ['everyone', 'friends', 'nobody'] as const;
export type SpaceInvitePolicy = (typeof SPACE_INVITE_POLICIES)[number];

export const PLAY_STYLES = [
  'casual',
  'competitive',
  'social',
  'learner',
] as const;
export type PlayStyle = (typeof PLAY_STYLES)[number];

export const REACTION_EMOJIS = [
  'heart',
  'fire',
  'clap',
  'trophy',
  'gg',
] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

const TIME_ZONE_NAME = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/;

export function isTimeZone(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 64 &&
    TIME_ZONE_NAME.test(value)
  );
}

export const visibilityLevelSchema = z.enum(VISIBILITY_LEVELS);
export const locationVisibilitySchema = z.enum(LOCATION_VISIBILITY_LEVELS);
export const friendRequestPolicySchema = z.enum(FRIEND_REQUEST_POLICIES);
export const spaceInvitePolicySchema = z.enum(SPACE_INVITE_POLICIES);
export const playStyleSchema = z.enum(PLAY_STYLES);
export const reactionEmojiSchema = z.enum(REACTION_EMOJIS);

export type ProfileDetails = {
  readonly city: string | null;
  readonly region: string | null;
  readonly country: string | null;
  readonly timezone: string | null;
  readonly latitudeMicros: number | null;
  readonly longitudeMicros: number | null;
  readonly playStyle: PlayStyle | null;
};

export const EMPTY_PROFILE_DETAILS: ProfileDetails = {
  city: null,
  region: null,
  country: null,
  timezone: null,
  latitudeMicros: null,
  longitudeMicros: null,
  playStyle: null,
};

export type SocialPrivacySettings = {
  readonly accountPrivate: boolean;
  readonly profileVisibility: VisibilityLevel;
  readonly locationVisibility: LocationVisibilityLevel;
  readonly activityVisibility: VisibilityLevel;
  readonly friendsVisibility: VisibilityLevel;
  readonly matchesVisibility: VisibilityLevel;
  readonly statsVisibility: VisibilityLevel;
  readonly presenceVisibility: VisibilityLevel;
  readonly friendRequestsPolicy: FriendRequestPolicy;
  readonly spaceInvitesPolicy: SpaceInvitePolicy;
  readonly discoverableInSearch: boolean;
  readonly discoverableInRecommendations: boolean;
};

export const DEFAULT_SOCIAL_PRIVACY: SocialPrivacySettings = {
  accountPrivate: false,
  profileVisibility: 'everyone',
  locationVisibility: 'city',
  activityVisibility: 'everyone',
  friendsVisibility: 'everyone',
  matchesVisibility: 'everyone',
  statsVisibility: 'everyone',
  presenceVisibility: 'everyone',
  friendRequestsPolicy: 'everyone',
  spaceInvitesPolicy: 'everyone',
  discoverableInSearch: true,
  discoverableInRecommendations: true,
};

export function coordsToMicros(degrees: number): number {
  return Math.round(degrees * 1_000_000);
}

export function microsToCoords(micros: number): number {
  return micros / 1_000_000;
}

export function formatVisibleLocation(
  details: Pick<ProfileDetails, 'city' | 'region' | 'country'>,
  visibility: LocationVisibilityLevel
): string | null {
  if (visibility === 'nobody') return null;
  const parts: string[] = [];
  if (visibility === 'city' && details.city) parts.push(details.city);
  if ((visibility === 'city' || visibility === 'region') && details.region) {
    parts.push(details.region);
  }
  if (details.country) parts.push(details.country);
  return parts.length > 0 ? parts.join(', ') : null;
}

export function canViewByVisibility(
  level: VisibilityLevel,
  relation: 'self' | 'friend' | 'other',
  accountPrivate: boolean
): boolean {
  if (relation === 'self') return true;
  if (level === 'nobody') return false;
  if (accountPrivate && relation !== 'friend') return false;
  if (level === 'friends') return relation === 'friend';
  return true;
}
