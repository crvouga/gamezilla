import {
  MEMBERSHIP_RECHECK_MIN_INTERVAL_MS,
  type MembershipRecheckTarget,
  membershipRecheckDue,
  scheduleMembershipRecheckAt,
} from '@libs/billing-shared-ts/membership-recheck';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { OutboxConsumerCtx } from '@pkgs/outbox-shared-ts/types';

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
  target: MembershipRecheckTarget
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
  billingLog(ctx.clock).warn('billing membership unverifiable; kept as is', {
    provider: target.provider,
  });
  return tracked;
}

async function recheck(
  ctx: OutboxConsumerCtx,
  provider: MembershipBilling,
  target: MembershipRecheckTarget
): Promise<MembershipReconciliation | null> {
  const change = await provider.readMembership(target.subscriptionId);
  if (change === null || change.provider !== provider.provider) return null;
  const reconciliation = await reconcileMembershipChange({
    transact: transactWithin(ctx.tx),
    clock: ctx.clock,
    createId: ctx.createId,
    provider,
    change,
    read: () => Promise.resolve(change),
    accountHint: null,
  });
  if (reconciliation.kind === 'unowned') return null;
  if (reconciliation.kind === 'projected' && reconciliation.applied)
    await recordPaymentEvidence(
      ctx.tx,
      reconciliation.accountId,
      provider.provider,
      {
        payments: await provider.readPayments(change.customerId),
        nowMs: ctx.clock.now(),
      }
    );
  billingLog(ctx.clock).info('billing membership rechecked', {
    provider: change.provider,
    status: change.membership.status,
    outcome: reconciliation.kind,
  });
  return reconciliation;
}

export function registerMembershipRecheck(
  registry: OutboxConsumerRegistry,
  providers: MembershipProviders | null
): void {
  registry.register({
    id: MEMBERSHIP_RECHECK_CONSUMER,
    on: membershipRecheckDue,
    handler: async (ctx, payload) => {
      const provider = providers?.byId.get(payload.provider);
      if (provider === undefined) return;
      const reconciliation = await recheck(ctx, provider, payload);
      if (reconciliation === null) {
        const tracked = await checkAgainLater(ctx, payload);
        return tracked.length === 0 ? undefined : { notifyUserIds: tracked };
      }
      const accountIds = reconciledAccounts(reconciliation);
      return accountIds.length > 0 ? { notifyUserIds: accountIds } : undefined;
    },
  });
}
