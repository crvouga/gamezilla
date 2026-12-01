import {
  CHECKOUT_OPEN_MS,
  checkoutSettlementDue,
  type PendingCheckout,
  recordPendingCheckout,
} from '@libs/billing-shared-ts/checkout-settlement';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { OutboxConsumerCtx } from '@pkgs/outbox-shared-ts/types';
import { transactWithin } from './apply-membership-change';
import {
  reconciledAccounts,
  reconcileMembershipChange,
} from './reconcile-membership-change';
import { countProviderUnavailable } from './reconciliation-metrics';

export const CHECKOUT_SETTLEMENT_CONSUMER = 'billing-checkout-settlement';

async function readLive(
  provider: MembershipBilling,
  customerId: string
): Promise<MembershipChange | null> {
  try {
    return await provider.readLiveMembership(customerId);
  } catch (error) {
    countProviderUnavailable();
    throw error;
  }
}

export async function settlePendingCheckout(
  ctx: OutboxConsumerCtx,
  provider: MembershipBilling,
  checkout: PendingCheckout
): Promise<readonly string[]> {
  const live = await readLive(provider, checkout.customerId);
  if (
    live === null ||
    live.provider !== provider.provider ||
    live.customerId !== checkout.customerId
  ) {
    const nowMs = ctx.clock.now();
    if (nowMs < checkout.startedAtMs + CHECKOUT_OPEN_MS)
      await recordPendingCheckout(ctx.tx, checkout, { stage: 'final', nowMs });
    return [];
  }
  return reconciledAccounts(
    await reconcileMembershipChange({
      transact: transactWithin(ctx.tx),
      clock: ctx.clock,
      createId: ctx.createId,
      provider,
      change: live,
      read: () => Promise.resolve(live),
      accountHint: checkout.accountId,
    })
  );
}

export function registerCheckoutSettlement(
  registry: OutboxConsumerRegistry,
  providers: MembershipProviders | null
): void {
  registry.register({
    id: CHECKOUT_SETTLEMENT_CONSUMER,
    on: checkoutSettlementDue,
    handler: async (ctx, checkout) => {
      const provider = providers?.byId.get(checkout.provider);
      if (provider === undefined) return;
      const accountIds = await settlePendingCheckout(ctx, provider, checkout);
      return { notifyUserIds: accountIds };
    },
  });
}
