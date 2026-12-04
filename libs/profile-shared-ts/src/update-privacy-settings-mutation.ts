import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import {
  friendRequestPolicySchema,
  locationVisibilitySchema,
  spaceInvitePolicySchema,
  visibilityLevelSchema,
} from './social-types';

export const updatePrivacySettingsArgs = z.object({
  accountPrivate: z.boolean(),
  profileVisibility: visibilityLevelSchema,
  locationVisibility: locationVisibilitySchema,
  activityVisibility: visibilityLevelSchema,
  friendsVisibility: visibilityLevelSchema,
  matchesVisibility: visibilityLevelSchema,
  statsVisibility: visibilityLevelSchema,
  presenceVisibility: visibilityLevelSchema,
  friendRequestsPolicy: friendRequestPolicySchema,
  spaceInvitesPolicy: spaceInvitePolicySchema,
  discoverableInSearch: z.boolean(),
  discoverableInRecommendations: z.boolean(),
});

export type UpdatePrivacySettingsInput = z.infer<
  typeof updatePrivacySettingsArgs
>;

export const updatePrivacySettingsMutation = defineMutation({
  name: 'updatePrivacySettings',
  args: updatePrivacySettingsArgs,
  async run({ tx, env }, args) {
    const id = env.actorId;
    await tx.run(sql`
      INSERT INTO profile_privacy_settings (
        id, owner_id, account_private, profile_visibility, location_visibility,
        activity_visibility, friends_visibility, matches_visibility,
        stats_visibility, presence_visibility, friend_requests_policy,
        space_invites_policy, discoverable_in_search,
        discoverable_in_recommendations, deleted_at
      ) VALUES (
        ${id}, ${id}, ${args.accountPrivate}, ${args.profileVisibility},
        ${args.locationVisibility}, ${args.activityVisibility},
        ${args.friendsVisibility}, ${args.matchesVisibility},
        ${args.statsVisibility}, ${args.presenceVisibility},
        ${args.friendRequestsPolicy}, ${args.spaceInvitesPolicy},
        ${args.discoverableInSearch}, ${args.discoverableInRecommendations}, NULL
      )
      ON CONFLICT (owner_id) DO UPDATE SET
        account_private = EXCLUDED.account_private,
        profile_visibility = EXCLUDED.profile_visibility,
        location_visibility = EXCLUDED.location_visibility,
        activity_visibility = EXCLUDED.activity_visibility,
        friends_visibility = EXCLUDED.friends_visibility,
        matches_visibility = EXCLUDED.matches_visibility,
        stats_visibility = EXCLUDED.stats_visibility,
        presence_visibility = EXCLUDED.presence_visibility,
        friend_requests_policy = EXCLUDED.friend_requests_policy,
        space_invites_policy = EXCLUDED.space_invites_policy,
        discoverable_in_search = EXCLUDED.discoverable_in_search,
        discoverable_in_recommendations = EXCLUDED.discoverable_in_recommendations,
        deleted_at = NULL
    `);
  },
});
