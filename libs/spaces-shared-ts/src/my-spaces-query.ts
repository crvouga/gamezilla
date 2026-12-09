import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

import { actorVisibleSpaceIdsSql } from './actor-visible-spaces-sql';

export const mySpaces = defineQuery({
  name: 'mySpaces',
  limit: 200,
  async run(ctx) {
    const actor = ctx.env.actorId;
    const visible = actorVisibleSpaceIdsSql(actor);
    const rows = await ctx.db.query(sql`
      SELECT
        s.id, s.title, s.host_id, s.created_at, s.stopped_at, s.ended_at, s.visibility,
        s.host_account_id, s.host_member_id, s.deleted_at
      FROM (${visible}) AS visible
      JOIN spaces AS s ON s.id = visible.id
      ORDER BY CASE WHEN (s.stopped_at IS NULL AND s.ended_at IS NULL) THEN 0 ELSE 1 END, s.id`);
    return { spaces: rows };
  },
});
