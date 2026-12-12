import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const chessPuzzleFeedSettings = defineQuery({
  name: 'chessPuzzleFeedSettings',
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT id, owner_id, config, deleted_at
      FROM chess_puzzle_feed_settings
      WHERE owner_id = ${ctx.env.actorId}
      ORDER BY id
    `);
    return { chess_puzzle_feed_settings: rows };
  },
});
