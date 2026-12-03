import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { Hono } from 'hono';
import { BillingCallbackRoutes } from './billing-callback-route';
import { reconcileBillingCallback } from './reconcile-billing-callback';

export class BillingApp {
  constructor(private readonly deps: BillingRouteDeps) {}

  build(): Hono {
    return new Hono().route(
      '/',
      new BillingCallbackRoutes({
        billing: this.deps.billing,
        clock: this.deps.clock,
        log: this.deps.log,
        reconcile: reconcileBillingCallback(this.deps),
      }).build()
    );
  }
}
