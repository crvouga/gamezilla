import { afterEach, expect, test } from 'bun:test';
import { applyMembershipChange } from '@libs/billing-server-ts/apply-membership-change';
import { refreshMembership } from '@libs/billing-shared-ts/billing-operations';
import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import type { BillingEngine } from './billing-engine';
import { NOW_MS, openBillingEngine } from './billing-engine';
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

const ENDED: MembershipChange = {
  ...TRIALING,
  membership: { ...TRIALING.membership, status: 'ended' },
};

let engine: BillingEngine | undefined;

afterEach(async () => {
  await engine?.dispose();
  engine = undefined;
});

async function open(current: () => MembershipChange) {
  engine = await openBillingEngine({
    adapters: [
      stubProvider({
        readMembership: async () => current(),
        readLiveMembership: async () => null,
      }),
    ],
  });
  await linkCustomer(engine.db, 'stub', 'cus_paid');
  await applyMembershipChange({
    sql: engine.db,
    clock: { now: () => NOW_MS },
    accountId: 'acc_1',
    change: TRIALING,
    readAtMs: NOW_MS,
  });
  return engine;
}

test('a membership the provider ended without telling anyone ends when the app asks', async () => {
  // regression: billing-refresh-keeps-ended-membership
  const world = await open(() => ENDED);
  const result = await world.run(refreshMembership, {});
  expect(result.outcome).toEqual({
    phase: 'succeeded',
    result: { confirmed: false },
  });
  expect(await membershipStatuses(world.db)).toEqual(['ended']);
  expect(world.notified).toEqual([
    'acc_1:billing:membership:billing_subscriptions',
  ]);
});

test('a known membership the provider cannot confirm is left as it was', async () => {
  const world = await open(() => {
    throw new Error('provider down');
  });
  const result = await world.run(refreshMembership, {});
  expect(result.outcome).toMatchObject({
    phase: 'rejected',
    code: 'provider_unavailable',
  });
  expect(await membershipStatuses(world.db)).toEqual(['trialing']);
  expect(world.notified).toEqual([]);
});
