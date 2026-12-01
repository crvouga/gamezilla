import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import {
  MEMBERSHIP_RECHECK_MIN_INTERVAL_MS,
  type MembershipRecheckTarget,
  membershipRecheckDue,
  scheduleMembershipRecheckAt,
} from '@libs/billing-shared-ts/membership-recheck';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

import { projectMembershipChange } from './apply-membership-change';
import { BillingSubscriptionRepository } from './billing-subscription-repository';

type RecheckCtx = { readonly tx: SqlTx; readonly clock: Clock };

function billingLog(clock: Clock) {
  return createLogger({ name: 'billing', now: () => clock.now() });
}

async function verifiedReading(
  ctx: RecheckCtx,
  provider: MembershipBilling,
  change: MembershipChange | null
): Promise<{ change: MembershipChange; accountId: string } | null> {
  if (change === null || change.provider !== provider.provider) return null;
  const accountId = await new CustomerLinks(ctx.tx).accountOf(
    change.provider,
    change.customerId
  );
  return accountId === null ? null : { change, accountId };
}

async function checkAgainLater(
  ctx: RecheckCtx,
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

export function registerMembershipRecheck(
  registry: OutboxConsumerRegistry,
  providers: MembershipProviders | null
): void {
  registry.register({
    id: 'billing-membership-recheck',
    on: membershipRecheckDue,
    handler: async (ctx, payload) => {
      const provider = providers?.byId.get(payload.provider);
      if (provider === undefined) return;
      const reading = await verifiedReading(
        ctx,
        provider,
        await provider.readMembership(payload.subscriptionId)
      );
      if (reading === null) {
        const tracked = await checkAgainLater(ctx, payload);
        return tracked.length === 0 ? undefined : { notifyUserIds: tracked };
      }
      const { change, accountId } = reading;
      const applied = await projectMembershipChange({
        tx: ctx.tx,
        clock: ctx.clock,
        accountId,
        change,
      });
      if (applied)
        await recordPaymentEvidence(ctx.tx, accountId, provider.provider, {
          payments: await provider.readPayments(change.customerId),
          nowMs: ctx.clock.now(),
        });
      billingLog(ctx.clock).info('billing membership rechecked', {
        provider: change.provider,
        status: change.membership.status,
        projected: applied,
      });
      return applied ? { notifyUserIds: [accountId] } : undefined;
    },
  });
}
