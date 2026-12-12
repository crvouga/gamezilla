import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const myCancellationFeedback = defineQuery({
  name: 'myCancellationFeedback',
  limit: 100,
  async run(ctx) {
    const rows = await ctx.db.query(sql`
      SELECT * FROM billing_cancellation_feedback WHERE account_id = ${ctx.env.actorId} ORDER BY id
    `);
    return { billing_cancellation_feedback: rows };
  },
});
