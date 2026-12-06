import type { AccountPrivacyContribution } from '@libs/sub-shared-ts/account-privacy';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { CustomerLinks } from './customer-links';

type CloseAccount = {
  readonly accountId: string;
  readonly provider: string;
  readonly subscriptionId: string;
  readonly customerId: string | null;
};
export const closeAccountMembership = createMessageNamespace(
  'billing',
  'privacy'
)(
  'close-membership',
  (value): value is CloseAccount =>
    isPlainRecord(value) &&
    ['accountId', 'provider', 'subscriptionId'].every(
      (field) => typeof value[field] === 'string'
    ) &&
    (typeof value['customerId'] === 'string' || value['customerId'] === null)
);

export const BILLING_PRIVACY: AccountPrivacyContribution = {
  name: 'payments and membership',
  snapshot: async ({ tx, env }) => ({
    cancellationFeedback: await tx.query(
      sql<
        Record<string, unknown>
      >`SELECT reason, comment, created_at, updated_at FROM billing_cancellation_feedback WHERE account_id = ${env.actorId} AND deleted_at IS NULL`
    ),
    memberships: await tx.query(
      sql<
        Record<string, unknown>
      >`SELECT provider, price_key, status, current_period_end, cancel_at_period_end, credit_cents FROM billing_subscriptions WHERE account_id = ${env.actorId}`
    ),
    payments: await tx.query(
      sql<
        Record<string, unknown>
      >`SELECT provider, paid_at, amount_minor, currency, refunded_minor FROM billing_payment_evidence WHERE account_id = ${env.actorId} AND deleted_at IS NULL`
    ),
  }),
  withdraw: async (ctx) => {
    await ctx.tx.run(
      sql`UPDATE billing_cancellation_feedback SET deleted_at = ${(ctx.env.serverNow ?? ctx.env.now)().toISOString()} WHERE account_id = ${ctx.env.actorId}`
    );
    const rows = await ctx.tx.query(
      sql<{
        provider: string;
        provider_subscription_id: string;
      }>`SELECT provider, provider_subscription_id FROM billing_subscriptions WHERE account_id = ${ctx.env.actorId} AND deleted_at IS NULL`
    );
    const confirmedAt = (ctx.env.serverNow ?? ctx.env.now)().toISOString();
    const customerByProvider = new Map<string, string | null>();
    const links = new CustomerLinks(ctx.tx);
    for (const provider of new Set(rows.map((row) => row.provider))) {
      customerByProvider.set(
        provider,
        await links.customerOf(ctx.env.actorId, provider)
      );
    }
    const closureRows = rows.map((row) => {
      const customerId = customerByProvider.get(row.provider) ?? null;
      return {
        row,
        customerId,
        values: [
          `${row.provider}:${row.provider_subscription_id}`,
          ctx.env.actorId,
          row.provider,
          row.provider_subscription_id,
          customerId,
          confirmedAt,
          'pending',
        ] as const,
      };
    });
    await runSqlChunks(closureRows, 50, async (chunk) => {
      await ctx.tx.run(
        sql`INSERT INTO billing_account_closures (id, account_id, provider, subscription_id, customer_id, confirmed_at, cancellation_status) VALUES ${bulk(chunk.map((entry) => entry.values))} ON CONFLICT (provider, subscription_id) DO NOTHING`
      );
    });
    for (const { row, customerId } of closureRows) {
      await new Outbox(ctx).send({
        id: ctx.env.createId(),
        message: closeAccountMembership({
          accountId: ctx.env.actorId,
          provider: row.provider,
          subscriptionId: row.provider_subscription_id,
          customerId,
        }),
      });
    }
    await ctx.tx.run(
      sql`UPDATE billing_subscriptions SET deleted_at = ${(ctx.env.serverNow ?? ctx.env.now)().toISOString()}, status = ${'ended'}, current_period_end = ${null}, cancel_at_period_end = ${true} WHERE account_id = ${ctx.env.actorId}`
    );
  },
  erase: async ({ tx, env }) => {
    await tx.run(
      sql`UPDATE billing_cancellation_feedback SET account_id = ${null}, subscription_id = ${null}, reason = ${null}, comment = ${null} WHERE account_id = ${env.actorId} AND deleted_at IS NOT NULL`
    );
    await tx.run(
      sql`UPDATE billing_subscriptions SET account_id = ${null}, price_key = ${null}, current_period_end = ${null}, credit_cents = ${null}, canceled_at = ${null} WHERE account_id = ${env.actorId} AND deleted_at IS NOT NULL`
    );
  },
  withdrawalStatus: async ({ tx, env }) => {
    const pending = await tx.query(
      sql<
        Record<string, unknown>
      >`SELECT id FROM billing_account_closures WHERE account_id = ${env.actorId} AND cancellation_status <> ${'complete'} AND deleted_at IS NULL`
    );
    return pending.length > 0 ? 'pending' : 'complete';
  },
};
