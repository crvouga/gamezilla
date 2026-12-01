import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { Hono } from 'hono';
import { BillingCallbackRoutes } from './billing-callback-route';
import { BillingCheckoutReturnRoutes } from './billing-checkout-return-route';
import { BillingCheckoutRoutes } from './billing-checkout-route';
import { BillingMembershipRefreshRoutes } from './billing-membership-refresh-route';
import { BillingPortalRoutes } from './billing-portal-route';

export class BillingApp {
  constructor(private readonly deps: BillingRouteDeps) {}

  build(): Hono {
    return new Hono()
      .route('/', new BillingCheckoutRoutes(this.deps).build())
      .route('/', new BillingCheckoutReturnRoutes(this.deps).build())
      .route('/', new BillingMembershipRefreshRoutes(this.deps).build())
      .route('/', new BillingPortalRoutes(this.deps).build())
      .route('/', new BillingCallbackRoutes(this.deps).build());
  }
}
