import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const ownPrivacySettings = defineQuery({
  name: 'ownPrivacySettings',
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT
        id, owner_id, account_private, profile_visibility, location_visibility,
        activity_visibility, friends_visibility, matches_visibility,
        stats_visibility, presence_visibility, friend_requests_policy,
        space_invites_policy, discoverable_in_search,
        discoverable_in_recommendations, created_at, updated_at, deleted_at
      FROM profile_privacy_settings
      WHERE owner_id = ${ctx.env.actorId} AND deleted_at IS NULL
    `);
    return { profile_privacy_settings: rows };
  },
});
