import { describe, expect, test } from 'bun:test';
import {
  CLOSED_CUSTOMER_PAYMENT_RECHECK_MS,
  CLOSED_CUSTOMER_PAYMENT_WATCH_MS,
} from '@libs/billing-server-ts/closed-customer-payments';
import type { MembershipPayment } from '@pkgs/billing-root-shared-ts/membership';
import {
  DAY_MS,
  DISCOVERY_NOW_MS,
  type DiscoveryWorld,
  MINUTE_MS,
  openDiscoveryWorld,
} from './membership-discovery-fixture';

const CLOSED_AT_MS = DISCOVERY_NOW_MS - 3 * DAY_MS;

function latePayment(id: string, paidAtMs: number): MembershipPayment {
  return { id, paidAtMs, amountMinor: 700, currency: 'usd', refundedMinor: 0 };
}

async function closedWithEndedMembership(
  w: DiscoveryWorld,
  name: string,
  confirmedAtMs = CLOSED_AT_MS
): Promise<void> {
  await w.openAccount(`acct-${name}`, true);
  await w.closeAccount({
    accountId: `acct-${name}`,
    customerId: `cus_${name}`,
    subscriptionId: `sub_${name}`,
    confirmedAtMs,
  });
  w.provider.put({
    id: `sub_${name}`,
    customerId: `cus_${name}`,
    accountId: `acct-${name}`,
    status: 'ended',
    periodEndMs: confirmedAtMs,
  });
}

describe('a payment taken after an account closure completed', () => {
  test('is refunded on a membership that is no longer live, with every notification lost', async () => {
    // regression: billing-closed-customer-payment-needs-webhook
    const w = await openDiscoveryWorld();
    try {
      await closedWithEndedMembership(w, 'gone');
      w.provider.payments = [
        latePayment('pay_before', CLOSED_AT_MS - DAY_MS),
        latePayment('pay_late', DISCOVERY_NOW_MS - MINUTE_MS),
      ];

      await w.tick();

      expect(w.provider.refunded).toEqual(['pay_late']);
      expect(await w.evidence()).toEqual(['pay_before', 'pay_late']);
      expect(await w.projections()).toEqual([]);
    } finally {
      await w.db.disconnect();
    }
  });

  test('is refunded once however often the provider is asked again', async () => {
    const w = await openDiscoveryWorld();
    try {
      await closedWithEndedMembership(w, 'once');
      w.provider.payments = [latePayment('pay_late', DISCOVERY_NOW_MS)];
      await w.tick();
      await w.ticksFor(CLOSED_CUSTOMER_PAYMENT_RECHECK_MS - 5 * MINUTE_MS);
      expect(w.provider.paymentReads).toEqual([
        'cus_once',
        'cus_once',
        'cus_once',
      ]);

      await w.ticksFor(2 * CLOSED_CUSTOMER_PAYMENT_RECHECK_MS);

      expect(w.provider.refunded).toEqual(['pay_late']);
      expect(w.provider.paymentReads.length).toBe(5);
    } finally {
      await w.db.disconnect();
    }
  });

  test('a later payment is still found days after the first check', async () => {
    const w = await openDiscoveryWorld();
    try {
      await closedWithEndedMembership(w, 'later');
      await w.tick();
      expect(w.provider.refunded).toEqual([]);

      await w.ticksFor(2 * DAY_MS);
      w.provider.payments = [latePayment('pay_retry', w.time.now)];
      await w.ticksFor(CLOSED_CUSTOMER_PAYMENT_RECHECK_MS);

      expect(w.provider.refunded).toEqual(['pay_retry']);
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('a payment taken after an account closure completed', () => {
  test('a closure past the watch window is no longer read', async () => {
    const w = await openDiscoveryWorld();
    try {
      await closedWithEndedMembership(
        w,
        'old',
        DISCOVERY_NOW_MS - CLOSED_CUSTOMER_PAYMENT_WATCH_MS - DAY_MS
      );
      await w.tick();
      expect(w.provider.paymentReads).toEqual([]);
    } finally {
      await w.db.disconnect();
    }
  });

  test('a customer the provider cannot read never holds up the others', async () => {
    const w = await openDiscoveryWorld({
      limits: { closedCustomersPerRun: 1 },
    });
    try {
      await closedWithEndedMembership(w, 'a', CLOSED_AT_MS - DAY_MS);
      await closedWithEndedMembership(w, 'b');
      w.provider.unreadableCustomers.add('cus_a');
      w.provider.payments = [latePayment('pay_b', DISCOVERY_NOW_MS)];

      await w.tick();
      await w.ticksFor(5 * MINUTE_MS);

      expect([...new Set(w.provider.paymentReads)]).toEqual(['cus_a', 'cus_b']);
      expect(w.provider.refunded).toEqual(['pay_b']);
    } finally {
      await w.db.disconnect();
    }
  });
});
