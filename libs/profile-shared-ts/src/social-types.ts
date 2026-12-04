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

export const ACTIVITY_POST_KINDS = ['status', 'lfg', 'milestone'] as const;
export type ActivityPostKind = (typeof ACTIVITY_POST_KINDS)[number];

export const REACTION_EMOJIS = [
  'heart',
  'fire',
  'clap',
  'trophy',
  'gg',
] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const PROFILE_BIO_MAX_LENGTH = 280;
export const PROFILE_DISPLAY_NAME_MAX_LENGTH = 64;
export const PROFILE_POST_MAX_LENGTH = 280;
export const PROFILE_LIST_MAX_ITEMS = 12;

export const visibilityLevelSchema = z.enum(VISIBILITY_LEVELS);
export const locationVisibilitySchema = z.enum(LOCATION_VISIBILITY_LEVELS);
export const friendRequestPolicySchema = z.enum(FRIEND_REQUEST_POLICIES);
export const spaceInvitePolicySchema = z.enum(SPACE_INVITE_POLICIES);
export const playStyleSchema = z.enum(PLAY_STYLES);
export const activityPostKindSchema = z.enum(ACTIVITY_POST_KINDS);
export const reactionEmojiSchema = z.enum(REACTION_EMOJIS);

export type ProfileDetails = {
  readonly displayName: string | null;
  readonly bio: string | null;
  readonly streetAddress: string | null;
  readonly city: string | null;
  readonly region: string | null;
  readonly postalCode: string | null;
  readonly country: string | null;
  readonly timezone: string | null;
  readonly latitudeMicros: number | null;
  readonly longitudeMicros: number | null;
  readonly languages: readonly string[];
  readonly favoriteGames: readonly string[];
  readonly interests: readonly string[];
  readonly playStyle: PlayStyle | null;
};

export const EMPTY_PROFILE_DETAILS: ProfileDetails = {
  displayName: null,
  bio: null,
  streetAddress: null,
  city: null,
  region: null,
  postalCode: null,
  country: null,
  timezone: null,
  latitudeMicros: null,
  longitudeMicros: null,
  languages: [],
  favoriteGames: [],
  interests: [],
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
