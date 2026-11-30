import { zValidator } from '@hono/zod-validator';
import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { billingNotConfigured } from '@libs/billing-shared-ts/billing-route-deps';
import { Hono } from 'hono';
import { z } from 'zod';
import { confirmPaidCheckout } from './confirm-paid-checkout';

const returnBodySchema = z.object({
  sessionId: z.string().min(1).max(255),
});

/**
 * A person back from a paid checkout asks the app to read that checkout now.
 * The membership is projected before the answer, so the next sync shows Plus
 * without waiting for the provider's news.
 */
export class BillingCheckoutReturnRoutes {
  constructor(private readonly deps: BillingRouteDeps) {}

  build(): Hono {
    const deps = this.deps;
    return new Hono().post(
      '/billing/checkout/return',
      zValidator('json', returnBodySchema),
      async (c) => {
        if (deps.billing === null) return billingNotConfigured(c);
        const sql = deps.getSqlClient();
        const auth = await deps.requireAuth(sql, c.req.raw);
        const outcome = await confirmPaidCheckout({
          deps,
          provider: deps.billing.checkout,
          accountId: auth.accountId,
          sessionId: c.req.valid('json').sessionId,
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
        if (outcome.kind === 'taken') {
          return c.json(
            { error: 'Billing customer belongs to another account' },
            409
          );
        }
        return c.json({ confirmed: outcome.kind === 'confirmed' }, 200);
      }
    );
  }
}
