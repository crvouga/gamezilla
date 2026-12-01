import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { Hono } from 'hono';
import { BillingCallbackRoutes } from './billing-callback-route';

export class BillingApp {
  constructor(private readonly deps: BillingRouteDeps) {}

  build(): Hono {
    return new Hono().route('/', new BillingCallbackRoutes(this.deps).build());
  }
}
