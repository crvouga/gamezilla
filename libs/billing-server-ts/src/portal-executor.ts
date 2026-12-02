import {
  BILLING_OPERATION_REJECTIONS,
  openBillingPortal,
} from '@libs/billing-shared-ts/billing-operations';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { MembershipRepository } from '@libs/billing-shared-ts/membership-repository';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { requireAction } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import type { BillingServices } from './billing-execution';
import {
  billingRun,
  providerStep,
  refuse,
  requireBillingAccount,
} from './billing-execution';
import { portalSchema } from './membership-change-schema';

const REFUSALS = BILLING_OPERATION_REJECTIONS;

function portalOrder(
  providers: MembershipProviders,
  governingProvider: string | null
): readonly string[] {
  const order = [
    ...(governingProvider === null ? [] : [governingProvider]),
    providers.checkout.provider,
    ...providers.byId.keys(),
  ];
  return [...new Set(order)].filter((id) => providers.byId.has(id));
}

async function findCustomer(
  sql: SqlClient,
  providers: MembershipProviders,
  accountId: string
): Promise<{ readonly provider: string; readonly customerId: string } | null> {
  const governing = await new MembershipRepository(sql).governing(accountId);
  const links = new CustomerLinks(sql);
  for (const provider of portalOrder(providers, governing?.provider ?? null)) {
    const customerId = await links.customerOf(accountId, provider);
    if (customerId !== null) return { provider, customerId };
  }
  return null;
}

export function portalExecutor(services: BillingServices) {
  return implementMutation(openBillingPortal, {
    authorize: async ({ env }) => {
      requireBillingAccount(services, env);
    },
    execute: async (ctx, { returnUrl }) => {
      const run = billingRun(services, ctx);
      const found = await findCustomer(
        run.deps.getSqlClient(),
        run.providers,
        run.accountId
      );
      const billing =
        found === null ? undefined : run.providers.byId.get(found.provider);
      if (found === null || billing === undefined)
        throw refuse(
          REFUSALS.noCustomer,
          'No billing customer for this account.'
        );
      const portal = await providerStep(run, {
        key: 'portal:open',
        provider: billing.provider,
        result: portalSchema,
        call: () =>
          billing.openPortal({
            accountId: run.accountId,
            customerId: found.customerId,
            returnUrl,
          }),
      });
      if (portal.url.length === 0)
        throw refuse(REFUSALS.providerNoUrl, 'Billing portal URL missing.');
      return requireAction({ provider: billing.provider }, { url: portal.url });
    },
  });
}
