import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import {
  BILLING_OPERATION_REJECTIONS,
  startCheckout,
} from '@libs/billing-shared-ts/billing-operations';
import { recordPendingCheckout } from '@libs/billing-shared-ts/checkout-settlement';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { MembershipRepository } from '@libs/billing-shared-ts/membership-repository';
import type {
  MembershipBilling,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import {
  isMembershipLive,
  readMembershipStatus,
} from '@pkgs/billing-root-shared-ts/precedence';
import { requireAction } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import {
  applyCurrentMembership,
  transactWith,
} from './apply-membership-change';
import type { BillingRun, BillingServices } from './billing-execution';
import {
  billingRun,
  providerReading,
  providerStep,
  refuse,
  requireBillingAccount,
} from './billing-execution';
import {
  nullableChangeSchema,
  startCheckoutResultSchema,
} from './membership-change-schema';

const REFUSALS = BILLING_OPERATION_REJECTIONS;

async function projectLiveMembership(
  run: BillingRun,
  at: MembershipBilling,
  checkout: Extract<StartCheckoutResult, { kind: 'live_membership' }>,
  readAtMs: number
): Promise<never> {
  const { change } = checkout;
  if (
    change.provider === at.provider &&
    change.customerId === checkout.customerId &&
    (await applyCurrentMembership({
      transact: transactWith(run.deps.getSqlClient()),
      clock: run.deps.clock,
      accountId: run.accountId,
      change,
      readAtMs,
      read: () => at.readMembership(change.subscriptionId),
    }))
  )
    await run.deps.notifyUser(run.accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  throw refuse(
    REFUSALS.membershipPending,
    'A membership payment is still being confirmed.'
  );
}

async function settleOtherProviders(
  run: BillingRun,
  checkoutProvider: MembershipBilling
): Promise<void> {
  const links = new CustomerLinks(run.deps.getSqlClient());
  for (const other of run.providers.byId.values()) {
    if (other.provider === checkoutProvider.provider) continue;
    const customerId = await links.customerOf(run.accountId, other.provider);
    if (customerId === null) continue;
    const closed = await providerReading(run, {
      key: `close:${other.provider}`,
      provider: other.provider,
      result: nullableChangeSchema,
      call: () => other.closeCheckouts(customerId),
    });
    if (closed.value !== null)
      await projectLiveMembership(
        run,
        other,
        {
          kind: 'live_membership',
          customerId,
          change: closed.value,
        },
        closed.readAtMs
      );
  }
}

async function linkFirstCustomer(
  run: BillingRun,
  provider: MembershipBilling,
  input: StartCheckoutInput,
  started: StartCheckoutResult
): Promise<StartCheckoutResult> {
  const outcome = await run.deps.getSqlClient().transaction((tx) =>
    new CustomerLinks(tx).link({
      accountId: input.accountId,
      provider: provider.provider,
      customerId: started.customerId,
      now: () => run.deps.clock.now(),
      createId: run.deps.createId,
    })
  );
  if (outcome.kind === 'taken')
    throw refuse(
      REFUSALS.customerTaken,
      'Billing customer belongs to another account.'
    );
  if (outcome.kind === 'already')
    return providerStep(run, {
      key: 'checkout:restart',
      provider: provider.provider,
      result: startCheckoutResultSchema,
      call: () =>
        provider.startCheckout({ ...input, customerId: outcome.customerId }),
    });
  await run.deps.notifyUser(input.accountId, 'billing:customer', [
    'auth_external_accounts',
  ]);
  return started;
}

async function checkoutInput(
  run: BillingRun,
  provider: MembershipBilling,
  returnUrl: string
): Promise<StartCheckoutInput & { readonly existing: string | null }> {
  const sql = run.deps.getSqlClient();
  const existing = await new CustomerLinks(sql).customerOf(
    run.accountId,
    provider.provider
  );
  return {
    accountId: run.accountId,
    customerId: existing,
    existing,
    email: await new ExternalAccountRepository(sql).readAccountEmail(
      run.accountId
    ),
    returnUrl,
  };
}

async function refuseIfMember(run: BillingRun): Promise<void> {
  const governing = await new MembershipRepository(
    run.deps.getSqlClient()
  ).governing(run.accountId);
  if (
    governing !== null &&
    isMembershipLive(readMembershipStatus(governing.status))
  )
    throw refuse(
      REFUSALS.hasMembership,
      'This account already has a membership.'
    );
}

export function checkoutExecutor(services: BillingServices) {
  return implementMutation(startCheckout, {
    authorize: async ({ env }) => {
      requireBillingAccount(services, env);
    },
    execute: async (ctx, { returnUrl }) => {
      const run = billingRun(services, ctx);
      await refuseIfMember(run);
      const provider = run.providers.checkout;
      await settleOtherProviders(run, provider);
      const { existing, ...input } = await checkoutInput(
        run,
        provider,
        returnUrl
      );
      const reading = await providerReading(run, {
        key: 'checkout:start',
        provider: provider.provider,
        result: startCheckoutResultSchema,
        call: () => provider.startCheckout(input),
      });
      const started = reading.value;
      const checkout =
        existing === null
          ? await linkFirstCustomer(run, provider, input, started)
          : started;
      if (checkout.kind === 'live_membership')
        return projectLiveMembership(run, provider, checkout, reading.readAtMs);
      if (checkout.url.length === 0)
        throw refuse(REFUSALS.providerNoUrl, 'Billing checkout URL missing.');
      const startedAtMs = run.deps.clock.now();
      await ctx.sql.transaction((tx) =>
        recordPendingCheckout(
          tx,
          {
            provider: provider.provider,
            accountId: run.accountId,
            customerId: checkout.customerId,
            startedAtMs,
          },
          { stage: 'grace', nowMs: startedAtMs }
        )
      );
      return requireAction(
        { provider: provider.provider },
        { url: checkout.url }
      );
    },
  });
}
