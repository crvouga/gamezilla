import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';

export const mySubscription = defineQuery({
  name: 'mySubscription',
  limit: 10,
  async run(ctx) {
    const account = ctx.env.actorId;
    const rows = await ctx.db.query(sql`
      SELECT
        id, account_id, provider, provider_subscription_id, price_key,
        status, current_period_end, cancel_at_period_end, credit_cents, canceled_at,
        confirmed_at,
        deleted_at
      FROM billing_subscriptions
      WHERE account_id = ${account}
      ORDER BY id`);
    return { billing_subscriptions: rows };
  },
});
