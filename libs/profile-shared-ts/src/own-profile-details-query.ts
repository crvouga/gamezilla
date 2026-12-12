import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const ownProfileDetails = defineQuery({
  name: 'ownProfileDetails',
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT
        id, owner_id, city, region, country, timezone, latitude_micros,
        longitude_micros, play_style, created_at, updated_at, deleted_at
      FROM profile_details
      WHERE owner_id = ${ctx.env.actorId}
      ORDER BY id
    `);
    return { profile_details: rows };
  },
});
