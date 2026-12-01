import '@libs/harness-ts/preload';
import { expect, test } from 'bun:test';
import {
  openBilling,
  subscribeToPlus,
} from '@libs/billing-harness-ts/billing-actions';
import { billingTier } from '@libs/billing-harness-ts/billing-reads';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { setNotificationPolicy } from '@libs/harness-ts/notification-actions';
import { PRODUCT_HARNESS_TIMEOUT_MS } from '@libs/harness-ts/product-harness-timeout';
import { SUPPRESS_EVERY_NOTIFICATION } from '@pkgs/harness-root-shared-ts/notification-policy';
import { openHarness } from './open-billing-harness';

test(
  'a person who subscribes while every notification is suppressed still gets their membership',
  async () => {
    await using s = await openHarness();
    await s.apply(setNotificationPolicy, SUPPRESS_EVERY_NOTIFICATION);
    await s.apply(signInWithGoogle, 'alice');
    await s.apply(openBilling, 'alice');
    await s.apply(subscribeToPlus, 'alice');
    expect(await s.read(billingTier, 'alice')).toBe('paid');
    const tally = await s.read((world) => world.harness.notifications.tally());
    expect(tally.suppressed).toBeGreaterThan(0);
  },
  PRODUCT_HARNESS_TIMEOUT_MS
);
