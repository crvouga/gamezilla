import { billingCustomerLinkProvider } from '@libs/auth-shared-ts/external-account-providers';
import {
  BILLING_EXTERNAL_SOURCE,
  type BillingSummaryValue,
  billingSummary,
} from '@libs/billing-shared-ts/billing-summary-query';
import { governingRow } from '@libs/billing-shared-ts/governing-row';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { ComposeCtx } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import {
  BILLING_LIVE_READ_MAX_AGE_MS,
  BILLING_LIVE_READ_MAX_STALE_MS,
  billingLiveReadKey,
} from './billing-reads';
import { nullableChangeSchema } from './membership-change-schema';

type StoredRow = {
  readonly status: string | null;
  readonly price_key: string | null;
  readonly current_period_end: string | null;
  readonly cancel_at_period_end: number | boolean | null;
  readonly credit_cents: number | string | null;
  readonly confirmed_at: string | Date | null;
};

type SummaryRow = NonNullable<BillingSummaryValue['membership']>;

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function momentOrNull(value: unknown): string | Date | null {
  return typeof value === 'string' || value instanceof Date ? value : null;
}

function flagOrNull(value: unknown): number | boolean | null {
  return typeof value === 'number' || typeof value === 'boolean' ? value : null;
}

function amountOrNull(value: unknown): number | string | null {
  return typeof value === 'number' || typeof value === 'string' ? value : null;
}

function storedRowOf(row: QueryRow): StoredRow {
  const periodEnd = momentOrNull(row['current_period_end']);
  return {
    status: textOrNull(row['status']),
    price_key: textOrNull(row['price_key']),
    current_period_end:
      periodEnd instanceof Date ? periodEnd.toISOString() : periodEnd,
    cancel_at_period_end: flagOrNull(row['cancel_at_period_end']),
    credit_cents: amountOrNull(row['credit_cents']),
    confirmed_at: momentOrNull(row['confirmed_at']),
  };
}

const UNCONFIRMED = new Set<string | null>([null, 'incomplete', 'ended']);

function flag(value: number | boolean | null): boolean | null {
  return value === null ? null : value === true || value === 1;
}

function credit(value: number | string | null): number | null {
  if (value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function timestamp(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function materializedRow(row: StoredRow): SummaryRow {
  return {
    status: row.status,
    price_key: row.price_key,
    current_period_end: row.current_period_end,
    cancel_at_period_end: flag(row.cancel_at_period_end),
    credit_cents: credit(row.credit_cents),
    confirmed_at: timestamp(row.confirmed_at),
  };
}

function providerRow(live: LiveMembership): SummaryRow {
  const { change } = live;
  return {
    status: change.membership.status,
    price_key: change.offerPriceKey,
    current_period_end:
      change.membership.periodEndMs === null
        ? null
        : new Date(change.membership.periodEndMs).toISOString(),
    cancel_at_period_end: change.membership.endsAtPeriodEnd,
    credit_cents: change.creditCents ?? null,
    confirmed_at: new Date(live.asOfMs).toISOString(),
  };
}

async function linkedCustomer(
  ctx: ComposeCtx,
  provider: string
): Promise<string | null> {
  const rows = await ctx.db.query(sql<{ external_id: string | null }>`
    SELECT external_id FROM auth_external_accounts
    WHERE user_id = ${ctx.env.actorId}
      AND provider = ${billingCustomerLinkProvider(provider)}
    LIMIT 1
  `);
  const id = rows[0]?.['external_id'];
  return typeof id === 'string' && id.length > 0 ? id : null;
}

type LiveMembership = {
  readonly change: MembershipChange;
  readonly asOfMs: number;
};

async function liveAtProviders(
  ctx: ComposeCtx,
  providers: MembershipProviders
): Promise<LiveMembership | null> {
  for (const provider of providers.byId.values()) {
    const customerId = await linkedCustomer(ctx, provider.provider);
    if (customerId === null) continue;
    const read = await ctx.external.read(
      {
        key: billingLiveReadKey(provider.provider, ctx.env.actorId),
        result: nullableChangeSchema,
        maxAgeMs: BILLING_LIVE_READ_MAX_AGE_MS,
        maxStaleMs: BILLING_LIVE_READ_MAX_STALE_MS,
      },
      () => provider.readLiveMembership(customerId)
    );
    const change = read.value;
    if (
      change !== null &&
      change.provider === provider.provider &&
      change.customerId === customerId
    )
      return { change, asOfMs: read.asOfMs };
  }
  return null;
}

export function billingSummaryRunner(
  providers: () => MembershipProviders | null
) {
  return implementQuery(billingSummary, {
    authorize: queryRequires(PERMISSION.billingManage),
    async compose(ctx): Promise<BillingSummaryValue> {
      const found = await ctx.db.query(sql<QueryRow>`
        SELECT status, price_key, current_period_end, cancel_at_period_end, credit_cents, confirmed_at
        FROM billing_subscriptions
        WHERE account_id = ${ctx.env.actorId} AND deleted_at IS NULL
        ORDER BY updated_at DESC
        LIMIT 50
      `);
      const rows = found.map(storedRowOf);
      const governing = governingRow(rows);
      const materialized: BillingSummaryValue = {
        membership: governing === null ? null : materializedRow(governing),
        confirmedBy: 'materialized',
      };
      const configured = providers();
      if (configured === null || !UNCONFIRMED.has(governing?.status ?? null))
        return materialized;
      try {
        const live = await liveAtProviders(ctx, configured);
        return live === null
          ? materialized
          : { membership: providerRow(live), confirmedBy: 'provider' };
      } catch (error) {
        if (error instanceof RetryableQueryError) return materialized;
        throw error;
      }
    },
  });
}

export const BILLING_SUMMARY_SOURCES = [BILLING_EXTERNAL_SOURCE] as const;
