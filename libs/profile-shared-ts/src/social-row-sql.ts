import sql from '@pkgs/sql-root-shared-ts/sql';

export function profileDetailsByOwnerSql(ownerId: string) {
  return sql<Record<string, unknown>>`
    SELECT
      id, owner_id, display_name, bio, street_address, city, region,
      postal_code, country, timezone, latitude_micros, longitude_micros,
      languages, favorite_games, interests, play_style
    FROM profile_details
    WHERE owner_id = ${ownerId} AND deleted_at IS NULL
    LIMIT 1
  `;
}

export function privacySettingsByOwnerSql(ownerId: string) {
  return sql<Record<string, unknown>>`
    SELECT
      id, owner_id, account_private, profile_visibility, location_visibility,
      activity_visibility, friends_visibility, matches_visibility,
      stats_visibility, presence_visibility, friend_requests_policy,
      space_invites_policy, discoverable_in_search,
      discoverable_in_recommendations
    FROM profile_privacy_settings
    WHERE owner_id = ${ownerId} AND deleted_at IS NULL
    LIMIT 1
  `;
}
