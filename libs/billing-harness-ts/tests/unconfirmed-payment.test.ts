import '@libs/harness-ts/preload';

import { expect, test } from 'bun:test';
import {
  openBilling,
  paymentConfirmationsHeld,
} from '@libs/billing-harness-ts/billing-actions';
import { billingTier } from '@libs/billing-harness-ts/billing-reads';
import { payAtCheckoutUnconfirmed } from '@libs/billing-harness-ts/checkout-actions';
import { letTimePass } from '@libs/harness-ts/actions';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { PRODUCT_HARNESS_TIMEOUT_MS } from '@libs/harness-ts/product-harness-timeout';
import { openHarness } from './open-billing-harness';

const EIGHT_DAYS_MS = 8 * 24 * 60 * 60 * 1000;

test(
  'a payment the provider has not confirmed gives no paid access eight days later',
  async () => {
    // regression: billing-unconfirmed-payment-confirmed-by-return-lookup
    await using s = await openHarness();
    await s.apply(signInWithGoogle, 'alice');
    await s.apply(openBilling, 'alice');
    await s.apply(payAtCheckoutUnconfirmed, 'alice');
    expect(await s.read(paymentConfirmationsHeld)).toBe(true);
    await s.apply(letTimePass, EIGHT_DAYS_MS);
    await s.apply(openBilling, 'alice');
    expect(await s.read(billingTier, 'alice')).toBe('free');
  },
  PRODUCT_HARNESS_TIMEOUT_MS
);
