import { membershipRecheckDue } from '@libs/billing-shared-ts/membership-recheck';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';

import { transactWithin } from './apply-membership-change';
import {
  reconciledAccounts,
  reconcileMembershipChange,
} from './reconcile-membership-change';

export const MEMBERSHIP_RECHECK_CONSUMER = 'billing-membership-recheck';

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
      const change = await provider.readMembership(payload.subscriptionId);
      if (change === null || change.provider !== provider.provider) return;
      const reconciliation = await reconcileMembershipChange({
        transact: transactWithin(ctx.tx),
        clock: ctx.clock,
        createId: ctx.createId,
        provider,
        change,
        read: () => Promise.resolve(change),
        accountHint: null,
      });
      const accountIds = reconciledAccounts(reconciliation);
      createLogger({
        name: 'billing',
        now: () => ctx.clock.now(),
      }).info('billing membership rechecked', {
        provider: change.provider,
        status: change.membership.status,
        outcome: reconciliation.kind,
      });
      return accountIds.length > 0 ? { notifyUserIds: accountIds } : undefined;
    },
  });
}
