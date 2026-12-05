import {
  BILLING_OPERATION_REJECTIONS,
  confirmCheckoutReturn,
  refreshMembership,
} from '@libs/billing-shared-ts/billing-operations';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import type { BillingServices } from './billing-execution';
import { billingRun, refuse, requireBillingAccount } from './billing-execution';
import { confirmPaidCheckout } from './confirm-paid-checkout';
import { reconcileAccountMembership } from './reconcile-account-membership';

const REFUSALS = BILLING_OPERATION_REJECTIONS;

export function confirmReturnExecutor(services: BillingServices) {
  return implementMutation(confirmCheckoutReturn, {
    authorize: async ({ env }) => {
      requireBillingAccount(services, env);
    },
    execute: async (ctx, { sessionId, provider }) => {
      const run = billingRun(services, ctx);
      const target =
        provider === undefined
          ? run.providers.checkout
          : run.providers.byId.get(provider);
      if (target === undefined)
        throw refuse(
          REFUSALS.providerUnavailable,
          'The billing provider is unavailable.'
        );
      const outcome = await confirmPaidCheckout({
        deps: run.deps,
        provider: target,
        accountId: run.accountId,
        sessionId,
      });
      if (outcome.kind === 'unavailable')
        throw refuse(
          REFUSALS.providerUnavailable,
          'The billing provider is unavailable.'
        );
      if (outcome.kind === 'taken')
        throw refuse(
          REFUSALS.customerTaken,
          'Billing customer belongs to another account.'
        );
      return { confirmed: outcome.kind === 'confirmed' };
    },
  });
}

export function refreshExecutor(services: BillingServices) {
  return implementMutation(refreshMembership, {
    authorize: async ({ env }) => {
      requireBillingAccount(services, env);
    },
    execute: async (ctx) => {
      const run = billingRun(services, ctx);
      const outcome = await reconcileAccountMembership({
        deps: run.deps,
        accountId: run.accountId,
      });
      if (outcome.kind === 'unavailable')
        throw refuse(
          REFUSALS.providerUnavailable,
          'The billing provider is unavailable.'
        );
      return { confirmed: outcome.kind === 'live' };
    },
  });
}
