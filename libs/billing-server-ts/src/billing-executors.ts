import type { BillingServices } from './billing-execution';
import { checkoutExecutor } from './checkout-executor';
import {
  confirmReturnExecutor,
  refreshExecutor,
} from './membership-sync-executors';
import { portalExecutor } from './portal-executor';

export function billingExecutors(services: BillingServices) {
  return [
    checkoutExecutor(services),
    portalExecutor(services),
    confirmReturnExecutor(services),
    refreshExecutor(services),
  ];
}
