import { afterEach, describe, expect, test } from 'bun:test';
import {
  confirmCheckoutReturn,
  refreshMembership,
} from '@libs/billing-shared-ts/billing-operations';
import type {
  MembershipBilling,
  MembershipChange,
  PaidCheckout,
} from '@pkgs/billing-root-shared-ts/membership';
import type { BillingEngine } from './billing-engine';
import { openBillingEngine } from './billing-engine';
import {
  linkCustomer,
  membershipStatuses,
  stubProvider,
} from './stub-provider';

const TRIALING: MembershipChange = {
  provider: 'stub',
  customerId: 'cus_paid',
  subscriptionId: 'sub_paid',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'trialing',
    periodEndMs: 1_900_000_000_000,
    endsAtPeriodEnd: false,
  },
};

let engine: BillingEngine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

function returning(paid: PaidCheckout | null, throws = false) {
  return stubProvider({
    readMembership: async () => (paid === null ? null : paid.change),
    readPaidCheckout: async () => {
      if (throws) throw new Error('provider down');
      return paid;
    },
  });
}

async function confirm(provider: MembershipBilling) {
  engine = await openBillingEngine({ adapters: [provider] });
  const result = await engine.run(confirmCheckoutReturn, {
    sessionId: 'cs_paid',
  });
  return { result, db: engine.db };
}

describe('confirmCheckoutReturn', () => {
  test('a paid return projects the membership before the webhook', async () => {
    // regression: billing-paid-return-waits-for-webhook
    const { result, db } = await confirm(
      returning({ accountId: 'acc_1', change: TRIALING })
    );
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: true },
    });
    expect(await membershipStatuses(db)).toEqual(['trialing']);
  });

  test('an unpaid return leaves the account without a membership', async () => {
    const { result, db } = await confirm(returning(null));
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: false },
    });
    expect(await membershipStatuses(db)).toEqual([]);
  });

  test('a checkout that belongs to another account is refused', async () => {
    const { result, db } = await confirm(
      returning({ accountId: 'someone-else', change: TRIALING })
    );
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'customer_taken',
    });
    expect(await membershipStatuses(db)).toEqual([]);
  });

  test('a provider that cannot be reached leaves the membership unwritten', async () => {
    const { result, db } = await confirm(returning(null, true));
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_unavailable',
    });
    expect(await membershipStatuses(db)).toEqual([]);
  });
});

type Reading = MembershipChange | null | 'down';

async function refreshWith(reading: Reading, linked: boolean) {
  const asked: string[] = [];
  engine = await openBillingEngine({
    adapters: [
      stubProvider({
        readMembership: async () => (reading === 'down' ? null : reading),
        readLiveMembership: async (customerId) => {
          asked.push(customerId);
          if (reading === 'down') throw new Error('provider down');
          return reading;
        },
      }),
    ],
  });
  if (linked) await linkCustomer(engine.db, 'stub', 'cus_paid');
  return { engine, asked };
}

describe('refreshMembership', () => {
  test('a membership the provider never announced is found when the app asks', async () => {
    // regression: billing-subscribed-shows-free
    const { engine, asked } = await refreshWith(TRIALING, true);
    expect(await membershipStatuses(engine.db)).toEqual([]);
    const result = await engine.run(refreshMembership, {});
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: true },
    });
    expect(asked).toEqual(['cus_paid']);
    expect(await membershipStatuses(engine.db)).toEqual(['trialing']);
    expect(engine.notified).toEqual([
      'acc_1:billing:membership:billing_subscriptions',
    ]);
  });

  test('asking again after the membership is known changes nothing', async () => {
    const { engine } = await refreshWith(TRIALING, true);
    await engine.run(refreshMembership, {});
    const again = await engine.run(refreshMembership, {});
    expect(again.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: true },
    });
    expect(await membershipStatuses(engine.db)).toEqual(['trialing']);
  });

  test('a person the provider has no live membership for stays without one', async () => {
    const { engine } = await refreshWith(null, true);
    const result = await engine.run(refreshMembership, {});
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: false },
    });
    expect(await membershipStatuses(engine.db)).toEqual([]);
  });

  test('a person who never reached checkout costs the provider nothing', async () => {
    const { engine, asked } = await refreshWith(TRIALING, false);
    const result = await engine.run(refreshMembership, {});
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: false },
    });
    expect(asked).toEqual([]);
  });

  test('a provider that cannot be reached is reported so the app can ask again', async () => {
    const { engine } = await refreshWith('down', true);
    const result = await engine.run(refreshMembership, {});
    expect(result.outcome).toMatchObject({
      phase: 'rejected',
      code: 'provider_unavailable',
    });
    expect(await membershipStatuses(engine.db)).toEqual([]);
  });

  test('a membership that belongs to another customer is never taken', async () => {
    const { engine } = await refreshWith(
      { ...TRIALING, customerId: 'cus_someone_else' },
      true
    );
    const result = await engine.run(refreshMembership, {});
    expect(result.outcome).toEqual({
      phase: 'succeeded',
      result: { confirmed: false },
    });
    expect(await membershipStatuses(engine.db)).toEqual([]);
  });
});
