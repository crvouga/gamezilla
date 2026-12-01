import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { billingNotConfigured } from '@libs/billing-shared-ts/billing-route-deps';
import { Hono } from 'hono';
import { reconcileAccountMembership } from './reconcile-account-membership';

export class BillingMembershipRefreshRoutes {
  constructor(private readonly deps: BillingRouteDeps) {}

  build(): Hono {
    const deps = this.deps;
    return new Hono().post('/billing/membership/refresh', async (c) => {
      if (deps.billing === null) return billingNotConfigured(c);
      const auth = await deps.requireAuth(deps.getSqlClient(), c.req.raw);
      const outcome = await reconcileAccountMembership({
        deps,
        accountId: auth.accountId,
      });
      if (outcome.kind === 'unavailable') {
        return c.json(
          {
            error: 'Billing provider unavailable',
            code: 'provider_unavailable',
          },
          503
        );
      }
      return c.json({ confirmed: outcome.kind === 'live' }, 200);
    });
  }
}
