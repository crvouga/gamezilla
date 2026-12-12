import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

import { actorVisibleSpacesPredicateSql } from './actor-visible-spaces-sql';

export const spaceByLink = defineQuery({
  name: 'spaceByLink',
  params: z.object({ spaceId: z.string().min(1) }),
  sampleParams: { spaceId: 'space_x' },
  limit: 1,
  async run(ctx, { spaceId }) {
    const visible = actorVisibleSpacesPredicateSql(ctx.env.actorId);
    const rows = await ctx.db.query(sql`
      SELECT
        id, title, host_id, created_at, stopped_at, ended_at, visibility,
        host_account_id, host_member_id, deleted_at
      FROM spaces
      WHERE id = ${spaceId} AND visibility = 'public'
      UNION
      SELECT
        id, title, host_id, created_at, stopped_at, ended_at, visibility,
        host_account_id, host_member_id, deleted_at
      FROM spaces
      WHERE id = ${spaceId} AND ${visible}
      ORDER BY id`);
    return { spaces: rows };
  },
});
