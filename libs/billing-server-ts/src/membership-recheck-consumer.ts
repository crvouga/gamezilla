import {
  MEMBERSHIP_RECHECK_MIN_INTERVAL_MS,
  type MembershipRecheckTarget,
  membershipRecheckAtMs,
  membershipRecheckDue,
  scheduleMembershipRecheckAt,
} from '@libs/billing-shared-ts/membership-recheck';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  MembershipBilling,
  MembershipChange,
  MembershipPayment,
  MembershipStatus,
} from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  defineOutboxConsumer,
  type OutboxConsumerRegistry,
} from '@pkgs/outbox-shared-ts/define-consumer';
import type { OutboxConsumerCtx } from '@pkgs/outbox-shared-ts/types';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { transactWithin } from './apply-membership-change';
import { BillingSubscriptionRepository } from './billing-subscription-repository';
import type { MembershipReconciliation } from './reconcile-membership-change';
import {
  reconciledAccounts,
  reconcileMembershipChange,
} from './reconcile-membership-change';

export const MEMBERSHIP_RECHECK_CONSUMER = 'billing-membership-recheck';

function billingLog(clock: Clock) {
  return createLogger({ name: 'billing', now: () => clock.now() });
}

async function checkAgainLater(
  ctx: OutboxConsumerCtx,
  target: MembershipRecheckTarget,
  reason: 'unverifiable' | 'provider_unavailable'
): Promise<readonly string[]> {
  const nowMs = ctx.clock.now();
  const tracked = await new BillingSubscriptionRepository(
    ctx.tx,
    ctx.clock
  ).trackUnconfirmed(target);
  await scheduleMembershipRecheckAt(ctx.tx, target, {
    atMs: nowMs + MEMBERSHIP_RECHECK_MIN_INTERVAL_MS,
    nowMs,
  });
  billingLog(ctx.clock).warn('billing membership not rechecked; kept as is', {
    provider: target.provider,
    reason,
  });
  return tracked;
}

function notifyTracked(
  accountIds: readonly string[]
): { readonly notifyUserIds: readonly string[] } | undefined {
  return accountIds.length === 0 ? undefined : { notifyUserIds: accountIds };
}

async function scheduleSuccessorRecheck(
  ctx: OutboxConsumerCtx,
  target: MembershipRecheckTarget
): Promise<void> {
  const rows = await ctx.tx.query(sql<{
    status: MembershipStatus;
    current_period_end: string | Date | null;
  }>`
    SELECT status, current_period_end
      FROM billing_subscriptions
     WHERE id = ${`${target.provider}:${target.subscriptionId}`}
       AND deleted_at IS NULL
  `);
  const row = rows[0];
  if (row === undefined) return;
  const nowMs = ctx.clock.now();
  const atMs = membershipRecheckAtMs(
    {
      status: row.status,
      periodEndMs:
        row.current_period_end === null
          ? null
          : new Date(row.current_period_end).getTime(),
    },
    nowMs
  );
  if (atMs !== null)
    await scheduleMembershipRecheckAt(ctx.tx, target, { atMs, nowMs });
}

type PreparedRecheck =
  | { readonly kind: 'provider_unavailable' }
  | { readonly kind: 'unverifiable' }
  | {
      readonly kind: 'ready';
      readonly provider: MembershipBilling;
      readonly change: MembershipChange;
      readonly readAtMs: number;
      readonly payments: readonly MembershipPayment[];
    };

async function prepareRecheck(
  providers: MembershipProviders | null,
  target: MembershipRecheckTarget,
  readAtMs: number
): Promise<PreparedRecheck> {
  const provider = providers?.byId.get(target.provider);
  if (provider === undefined) return { kind: 'provider_unavailable' };
  const change = await provider.readMembership(target.subscriptionId);
  if (change === null || change.provider !== provider.provider) {
    return { kind: 'unverifiable' };
  }
  const payments = await provider.readPayments(change.customerId);
  return { kind: 'ready', provider, change, readAtMs, payments };
}

function cachedProvider(
  provider: MembershipBilling,
  customerId: string,
  payments: readonly MembershipPayment[]
): MembershipBilling {
  return {
    ...provider,
    readPayments: (cid) =>
      cid === customerId
        ? Promise.resolve(payments)
        : provider.readPayments(cid),
  };
}

async function applyPreparedRecheck(
  ctx: OutboxConsumerCtx,
  prepared: Extract<PreparedRecheck, { kind: 'ready' }>
): Promise<MembershipReconciliation | null> {
  const cached = cachedProvider(
    prepared.provider,
    prepared.change.customerId,
    prepared.payments
  );
  const reconciliation = await reconcileMembershipChange({
    transact: transactWithin(ctx.tx),
    clock: ctx.clock,
    createId: ctx.createId,
    provider: cached,
    change: prepared.change,
    readAtMs: prepared.readAtMs,
    read: () => Promise.resolve(prepared.change),
    accountHint: null,
  });
  if (reconciliation.kind === 'unowned') return null;
  if (reconciliation.kind === 'projected' && reconciliation.applied)
    await recordPaymentEvidence(
      ctx.tx,
      reconciliation.accountId,
      prepared.provider.provider,
      {
        payments: prepared.payments,
        nowMs: ctx.clock.now(),
      }
    );
  billingLog(ctx.clock).info('billing membership rechecked', {
    provider: prepared.change.provider,
    status: prepared.change.membership.status,
    outcome: reconciliation.kind,
  });
  return reconciliation;
}

export function registerMembershipRecheck(
  registry: OutboxConsumerRegistry,
  providers: MembershipProviders | null
): void {
  registry.register(
    defineOutboxConsumer({
      id: MEMBERSHIP_RECHECK_CONSUMER,
      on: membershipRecheckDue,
      prepare: (ctx, payload) =>
        prepareRecheck(providers, payload, ctx.clock.now()),
      handler: async (ctx, payload, prepared) => {
        if (prepared.kind !== 'ready') {
          return notifyTracked(
            await checkAgainLater(ctx, payload, prepared.kind)
          );
        }
        const reconciliation = await applyPreparedRecheck(ctx, prepared);
        if (reconciliation === null) {
          return notifyTracked(
            await checkAgainLater(ctx, payload, 'unverifiable')
          );
        }
        await scheduleSuccessorRecheck(ctx, payload);
        const accountIds = reconciledAccounts(reconciliation);
        return accountIds.length > 0
          ? { notifyUserIds: accountIds }
          : undefined;
      },
    })
  );
}
