import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const profile = defineTable({
  domain: 'profile',
  name: 'profile',
  columns: {
    username: 'text',
    avatar_config: 'json',
    username_changed_at: 'timestamp',
    username_norm: 'text',
    account_kind: 'text',
  },
  uniqueIndexes: [['username_norm']],
});

export const profileDetails = defineTable({
  domain: 'profile',
  name: 'profile_details',
  columns: {
    owner_id: 'text',
    display_name: 'text',
    bio: 'text',
    street_address: 'text',
    city: 'text',
    region: 'text',
    postal_code: 'text',
    country: 'text',
    timezone: 'text',
    latitude_micros: 'integer',
    longitude_micros: 'integer',
    languages: 'json',
    favorite_games: 'json',
    interests: 'json',
    play_style: 'text',
  },
  uniqueIndexes: [['owner_id']],
});

export const profilePrivacySettings = defineTable({
  domain: 'profile',
  name: 'profile_privacy_settings',
  columns: {
    owner_id: 'text',
    account_private: { type: 'boolean', backfill: { sql: 'FALSE' } },
    profile_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    location_visibility: { type: 'text', backfill: { sql: "'city'" } },
    activity_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    friends_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    matches_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    stats_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    presence_visibility: { type: 'text', backfill: { sql: "'everyone'" } },
    friend_requests_policy: { type: 'text', backfill: { sql: "'everyone'" } },
    space_invites_policy: { type: 'text', backfill: { sql: "'everyone'" } },
    discoverable_in_search: { type: 'boolean', backfill: { sql: 'TRUE' } },
    discoverable_in_recommendations: {
      type: 'boolean',
      backfill: { sql: 'TRUE' },
    },
  },
  uniqueIndexes: [['owner_id']],
});

export const profileActivityPosts = defineTable({
  domain: 'profile',
  name: 'profile_activity_posts',
  columns: {
    author_id: 'text',
    body: 'text',
    kind: 'text',
    game_id: 'text',
    visibility: 'text',
  },
  indexes: [['author_id', 'created_at']],
});

export const profileActivityReactions = defineTable({
  domain: 'profile',
  name: 'profile_activity_reactions',
  columns: {
    target_key: 'text',
    target_owner_id: 'text',
    user_id: 'text',
    emoji: 'text',
  },
  uniqueIndexes: [['target_key', 'user_id']],
  indexes: [['target_owner_id', 'target_key']],
});

export const PROFILE_TABLES = [
  profile,
  profileDetails,
  profilePrivacySettings,
  profileActivityPosts,
  profileActivityReactions,
] as const;
