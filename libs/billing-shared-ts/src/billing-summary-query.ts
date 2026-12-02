import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

export const BILLING_EXTERNAL_SOURCE = 'external:billing';
export const BILLING_SUMMARY_STALE_MS = 60_000;

const membershipRow = z.object({
  status: z.string().nullable(),
  price_key: z.string().nullable(),
  current_period_end: z.string().nullable(),
  cancel_at_period_end: z.boolean().nullable(),
  credit_cents: z.number().nullable(),
  confirmed_at: z.string().nullable(),
});

export const BillingSummary = z.object({
  membership: membershipRow.nullable(),
  confirmedBy: z.enum(['materialized', 'provider']),
});

export type BillingSummaryValue = z.infer<typeof BillingSummary>;

export const billingSummary = defineQuery({
  name: 'billingSummary',
  result: BillingSummary,
  retention: 'essential',
  staleAfterMs: BILLING_SUMMARY_STALE_MS,
  sources: ['billing_subscriptions', BILLING_EXTERNAL_SOURCE],
  prewarm: () => ({}),
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}` as Topic],
});
