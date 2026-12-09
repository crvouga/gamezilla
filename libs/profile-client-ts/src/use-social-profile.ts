import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  createActivityPostMutation,
  deleteActivityPostMutation,
  toggleActivityReactionMutation,
} from '@libs/profile-shared-ts/activity-mutations';
import {
  userActivityFeed,
  userFriendsList,
  userProfileView,
} from '@libs/profile-shared-ts/social-result-queries';
import {
  privacySettingsByOwnerSql,
  profileDetailsByOwnerSql,
} from '@libs/profile-shared-ts/social-row-sql';
import {
  type ActivityPostKind,
  DEFAULT_SOCIAL_PRIVACY,
  EMPTY_PROFILE_DETAILS,
  type FriendRequestPolicy,
  type LocationVisibilityLevel,
  type PlayStyle,
  type ProfileDetails,
  type ReactionEmoji,
  type SocialPrivacySettings,
  type SpaceInvitePolicy,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import {
  type UpdatePrivacySettingsInput,
  updatePrivacySettingsMutation,
} from '@libs/profile-shared-ts/update-privacy-settings-mutation';
import {
  type UpdateProfileDetailsInput,
  updateProfileDetailsMutation,
} from '@libs/profile-shared-ts/update-profile-details-mutation';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { createMemo, createSignal } from 'solid-js';

function parseList(raw: unknown): readonly string[] {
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

function asStr(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

function asNum(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

function asBool(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  return fallback;
}

function asVis(raw: unknown, fallback: VisibilityLevel): VisibilityLevel {
  if (raw === 'everyone' || raw === 'friends' || raw === 'nobody') return raw;
  return fallback;
}

function asLocVis(
  raw: unknown,
  fallback: LocationVisibilityLevel
): LocationVisibilityLevel {
  if (
    raw === 'city' ||
    raw === 'region' ||
    raw === 'country' ||
    raw === 'nobody'
  ) {
    return raw;
  }
  return fallback;
}

function asFriendPolicy(
  raw: unknown,
  fallback: FriendRequestPolicy
): FriendRequestPolicy {
  if (raw === 'everyone' || raw === 'friends_of_friends' || raw === 'nobody') {
    return raw;
  }
  return fallback;
}

function asSpacePolicy(
  raw: unknown,
  fallback: SpaceInvitePolicy
): SpaceInvitePolicy {
  if (raw === 'everyone' || raw === 'friends' || raw === 'nobody') return raw;
  return fallback;
}

function detailsFromRow(
  r: Record<string, unknown> | undefined
): ProfileDetails {
  if (r === undefined) return EMPTY_PROFILE_DETAILS;
  return {
    displayName: asStr(r['display_name']),
    bio: asStr(r['bio']),
    streetAddress: asStr(r['street_address']),
    city: asStr(r['city']),
    region: asStr(r['region']),
    postalCode: asStr(r['postal_code']),
    country: asStr(r['country']),
    timezone: asStr(r['timezone']),
    latitudeMicros: asNum(r['latitude_micros']),
    longitudeMicros: asNum(r['longitude_micros']),
    languages: parseList(r['languages']),
    favoriteGames: parseList(r['favorite_games']),
    interests: parseList(r['interests']),
    playStyle: asPlayStyle(r['play_style']),
  };
}

function privacyFromRow(
  r: Record<string, unknown> | undefined
): SocialPrivacySettings {
  if (r === undefined) return DEFAULT_SOCIAL_PRIVACY;
  return {
    accountPrivate: asBool(
      r['account_private'],
      DEFAULT_SOCIAL_PRIVACY.accountPrivate
    ),
    profileVisibility: asVis(
      r['profile_visibility'],
      DEFAULT_SOCIAL_PRIVACY.profileVisibility
    ),
    locationVisibility: asLocVis(
      r['location_visibility'],
      DEFAULT_SOCIAL_PRIVACY.locationVisibility
    ),
    activityVisibility: asVis(
      r['activity_visibility'],
      DEFAULT_SOCIAL_PRIVACY.activityVisibility
    ),
    friendsVisibility: asVis(
      r['friends_visibility'],
      DEFAULT_SOCIAL_PRIVACY.friendsVisibility
    ),
    matchesVisibility: asVis(
      r['matches_visibility'],
      DEFAULT_SOCIAL_PRIVACY.matchesVisibility
    ),
    statsVisibility: asVis(
      r['stats_visibility'],
      DEFAULT_SOCIAL_PRIVACY.statsVisibility
    ),
    presenceVisibility: asVis(
      r['presence_visibility'],
      DEFAULT_SOCIAL_PRIVACY.presenceVisibility
    ),
    friendRequestsPolicy: asFriendPolicy(
      r['friend_requests_policy'],
      DEFAULT_SOCIAL_PRIVACY.friendRequestsPolicy
    ),
    spaceInvitesPolicy: asSpacePolicy(
      r['space_invites_policy'],
      DEFAULT_SOCIAL_PRIVACY.spaceInvitesPolicy
    ),
    discoverableInSearch: asBool(
      r['discoverable_in_search'],
      DEFAULT_SOCIAL_PRIVACY.discoverableInSearch
    ),
    discoverableInRecommendations: asBool(
      r['discoverable_in_recommendations'],
      DEFAULT_SOCIAL_PRIVACY.discoverableInRecommendations
    ),
  };
}

export function useOwnProfileDetails() {
  const myId = useMyId();
  const { rows, isLoading } = createQuery(() =>
    profileDetailsByOwnerSql(myId())
  );
  const mutations = useMutationClient();
  const [isSaving, setIsSaving] = createSignal(false);
  const details = createMemo((): ProfileDetails => detailsFromRow(rows()[0]));
  const saveDetails = async (input: UpdateProfileDetailsInput) => {
    setIsSaving(true);
    try {
      const result = await mutations.mutate(updateProfileDetailsMutation, {
        ...input,
        languages: input.languages ?? [],
        favoriteGames: input.favoriteGames ?? [],
        interests: input.interests ?? [],
      });
      if (!result.ok) throw new Error(result.failures[0]?.message);
    } finally {
      setIsSaving(false);
    }
  };
  return { details, isLoading, saveDetails, isSaving };
}

export function useOwnPrivacySettings() {
  const myId = useMyId();
  const { rows, isLoading } = createQuery(() =>
    privacySettingsByOwnerSql(myId())
  );
  const mutations = useMutationClient();
  const [isSaving, setIsSaving] = createSignal(false);
  const settings = createMemo(
    (): SocialPrivacySettings => privacyFromRow(rows()[0])
  );
  const savePrivacy = async (input: UpdatePrivacySettingsInput) => {
    setIsSaving(true);
    try {
      const result = await mutations.mutate(
        updatePrivacySettingsMutation,
        input
      );
      if (!result.ok) throw new Error(result.failures[0]?.message);
    } finally {
      setIsSaving(false);
    }
  };
  return { settings, isLoading, savePrivacy, isSaving };
}

export function useUserProfileView(userId: () => string) {
  return createQuery(userProfileView, () => ({
    userId: userId() || '__pending__',
  }));
}

export function useUserActivityFeed(userId: () => string) {
  const query = createQuery(userActivityFeed, () => ({
    userId: userId() || '__pending__',
  }));
  const mutations = useMutationClient();
  const createId = useCreateId();
  const [isPosting, setIsPosting] = createSignal(false);

  const createPost = async (args: {
    readonly body: string;
    readonly kind: ActivityPostKind;
    readonly gameId?: string | null;
    readonly visibility: VisibilityLevel;
  }) => {
    setIsPosting(true);
    try {
      await mutations.mutate(createActivityPostMutation, {
        id: createId(),
        body: args.body,
        kind: args.kind,
        gameId: args.gameId ?? null,
        visibility: args.visibility,
      });
    } finally {
      setIsPosting(false);
    }
  };
  const deletePost = async (postId: string) => {
    const rawId = postId.startsWith('post:') ? postId.slice(5) : postId;
    await mutations.mutate(deleteActivityPostMutation, { id: rawId });
  };
  const toggleReaction = async (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => {
    await mutations.mutate(toggleActivityReactionMutation, {
      id: createId(),
      targetKey,
      targetOwnerId,
      emoji,
    });
  };
  return {
    query,
    createPost,
    deletePost,
    toggleReaction,
    isPosting,
  };
}

export function useUserFriendsList(userId: () => string) {
  return createQuery(userFriendsList, () => ({
    userId: userId() || '__pending__',
  }));
}
