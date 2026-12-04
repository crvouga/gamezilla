import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const ownProfileDetails = defineQuery({
  name: 'ownProfileDetails',
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT
        id, owner_id, display_name, bio, street_address, city, region,
        postal_code, country, timezone, latitude_micros, longitude_micros,
        languages, favorite_games, interests, play_style, created_at, updated_at, deleted_at
      FROM profile_details
      WHERE owner_id = ${ctx.env.actorId} AND deleted_at IS NULL
    `);
    return { profile_details: rows };
  },
});
