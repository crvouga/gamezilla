import type { AccountPrivacyContribution } from '@libs/sub-shared-ts/account-privacy';
import sql from '@pkgs/sql-root-shared-ts/sql';

export const PROFILE_PRIVACY: AccountPrivacyContribution = {
  name: 'profile',
  snapshot: async ({ tx, env }) => {
    const [profiles, details, privacy, posts] = await Promise.all([
      tx.query(
        sql<
          Record<string, unknown>
        >`SELECT username, avatar_config, username_changed_at, created_at FROM profile WHERE id = ${env.actorId} AND deleted_at IS NULL`
      ),
      tx.query(
        sql<
          Record<string, unknown>
        >`SELECT display_name, bio, street_address, city, region, postal_code, country, timezone, latitude_micros, longitude_micros, languages, favorite_games, interests, play_style FROM profile_details WHERE owner_id = ${env.actorId} AND deleted_at IS NULL`
      ),
      tx.query(
        sql<
          Record<string, unknown>
        >`SELECT account_private, profile_visibility, location_visibility, activity_visibility, friends_visibility, matches_visibility, stats_visibility, presence_visibility, friend_requests_policy, space_invites_policy, discoverable_in_search, discoverable_in_recommendations FROM profile_privacy_settings WHERE owner_id = ${env.actorId} AND deleted_at IS NULL`
      ),
      tx.query(
        sql<
          Record<string, unknown>
        >`SELECT id, body, kind, game_id, visibility, created_at FROM profile_activity_posts WHERE author_id = ${env.actorId} AND deleted_at IS NULL`
      ),
    ]);
    return [...profiles, ...details, ...privacy, ...posts];
  },
  withdraw: async ({ tx, env }) => {
    const now = (env.serverNow ?? env.now)().toISOString();
    await tx.run(
      sql`UPDATE profile SET deleted_at = ${now} WHERE id = ${env.actorId}`
    );
    await tx.run(
      sql`UPDATE profile_details SET deleted_at = ${now} WHERE owner_id = ${env.actorId}`
    );
    await tx.run(
      sql`UPDATE profile_privacy_settings SET deleted_at = ${now} WHERE owner_id = ${env.actorId}`
    );
    await tx.run(
      sql`UPDATE profile_activity_posts SET deleted_at = ${now} WHERE author_id = ${env.actorId}`
    );
    await tx.run(
      sql`UPDATE profile_activity_reactions SET deleted_at = ${now} WHERE user_id = ${env.actorId} OR target_owner_id = ${env.actorId}`
    );
  },
  erase: async ({ tx, env }) => {
    await tx.run(
      sql`UPDATE profile SET username = ${''}, username_norm = ${null}, avatar_config = ${null}, username_changed_at = ${null} WHERE id = ${env.actorId} AND deleted_at IS NOT NULL`
    );
    await tx.run(
      sql`UPDATE profile_details SET display_name = ${null}, bio = ${null}, street_address = ${null}, city = ${null}, region = ${null}, postal_code = ${null}, country = ${null}, timezone = ${null}, latitude_micros = ${null}, longitude_micros = ${null}, languages = ${null}, favorite_games = ${null}, interests = ${null}, play_style = ${null} WHERE owner_id = ${env.actorId} AND deleted_at IS NOT NULL`
    );
    await tx.run(
      sql`UPDATE profile_activity_posts SET body = ${''}, game_id = ${null} WHERE author_id = ${env.actorId} AND deleted_at IS NOT NULL`
    );
  },
};
