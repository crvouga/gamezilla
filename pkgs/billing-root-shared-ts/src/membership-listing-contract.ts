import { expect, test } from 'bun:test';
import {
  CONTRACT_ENDED_AT_MS,
  CONTRACT_EXPECTED,
  CONTRACT_NOW_MS,
} from './contract-fixtures';
import type {
  ContractSubscription,
  ContractUnreachable,
  MembershipBillingContractHarness,
} from './membership-contract-harness';

const SUBSCRIPTION: ContractSubscription = {
  id: 'sub_contract',
  customerId: 'cus_contract',
  priceKey: 'subscription_monthly',
  situation: 'active',
};

const DAY_MS = 24 * 60 * 60 * 1000;

const ONLY_LIVE = null;

async function listEverything(
  harness: MembershipBillingContractHarness,
  limit: number,
  endedSinceMs: number | null = ONLY_LIVE,
  customerId: string | null = null
) {
  const listed = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const read = await harness.billing.listMemberships({
      cursor,
      limit,
      endedSinceMs,
      customerId,
    });
    expect(read.memberships.length).toBeLessThanOrEqual(limit);
    listed.push(...read.memberships);
    cursor = read.cursor;
    if (cursor === null) return listed;
  }
  throw new Error('listing never finished');
}

function describeEndedListing(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('listing reports a membership that ended inside the window it is asked for', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_over',
      situation: 'canceled_immediately',
      accountId: 'acct-over',
    });
    expect(
      await listEverything(harness, 10, CONTRACT_ENDED_AT_MS - DAY_MS)
    ).toEqual([
      {
        subscriptionId: 'sub_over',
        customerId: SUBSCRIPTION.customerId,
        accountId: 'acct-over',
        membership: CONTRACT_EXPECTED.canceled_immediately,
      },
    ]);
  });

  test('listing leaves out a membership that ended before the window it is asked for', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_long_over',
      situation: 'canceled_immediately',
    });
    expect(await listEverything(harness, 10, CONTRACT_NOW_MS)).toEqual([]);
  });
}

function describeScopedListing(
  open: () => Promise<MembershipBillingContractHarness>,
  unreachable: ContractUnreachable
): void {
  test('listing for one customer reports only that customer’s memberships', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_mine',
      customerId: 'cus_mine',
      situation: 'canceled_immediately',
    });
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_theirs',
      customerId: 'cus_theirs',
      situation: 'active',
    });
    const listed = await listEverything(
      harness,
      10,
      CONTRACT_ENDED_AT_MS - DAY_MS,
      'cus_mine'
    );
    expect(listed.map((entry) => entry.subscriptionId)).toEqual(['sub_mine']);
  });

  const unpaidReason = unreachable.first_payment_incomplete;
  if (unpaidReason !== undefined) {
    test(`listing leaves out a first payment that never completed: it cannot arise: ${unpaidReason}`, () => {
      expect(unpaidReason.trim().length).toBeGreaterThan(0);
    });
    return;
  }
  test('listing leaves out a first payment that never completed even when asked for ended memberships', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_unpaid',
      situation: 'first_payment_incomplete',
    });
    expect(await listEverything(harness, 10, CONTRACT_NOW_MS - DAY_MS)).toEqual(
      []
    );
  });
}

export function describeListing(
  open: () => Promise<MembershipBillingContractHarness>,
  unreachable: ContractUnreachable
): void {
  describeEndedListing(open);
  describeScopedListing(open, unreachable);
  describeLiveListing(open);
  describePagedListing(open);
}

function describeLiveListing(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('listing reports a live membership with the account it was bought for', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_listed',
      situation: 'trialing',
      accountId: 'acct-listed',
    });
    expect(await listEverything(harness, 10)).toEqual([
      {
        subscriptionId: 'sub_listed',
        customerId: SUBSCRIPTION.customerId,
        accountId: 'acct-listed',
        membership: CONTRACT_EXPECTED.trialing,
      },
    ]);
  });

  test('listing leaves out memberships that ended when asked only for live ones', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_over',
      situation: 'canceled_immediately',
    });
    expect(await listEverything(harness, 10)).toEqual([]);
  });
}

function describePagedListing(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('listing page by page visits every live membership once', async () => {
    const harness = await open();
    const ids = ['sub_a', 'sub_b', 'sub_c', 'sub_d', 'sub_e'];
    for (const id of ids)
      harness.setSubscription({
        ...SUBSCRIPTION,
        id,
        customerId: `cus_${id}`,
      });
    const listed = await listEverything(harness, 2);
    expect(listed.map((entry) => entry.subscriptionId).sort()).toEqual(ids);
    expect(listed.every((entry) => entry.accountId === null)).toBe(true);
  });

  test('listing from a cursor continues where the last page stopped', async () => {
    const harness = await open();
    for (const id of ['sub_a', 'sub_b', 'sub_c'])
      harness.setSubscription({ ...SUBSCRIPTION, id, customerId: `cus_${id}` });
    const first = await harness.billing.listMemberships({
      cursor: null,
      limit: 2,
      endedSinceMs: ONLY_LIVE,
      customerId: null,
    });
    const again = await harness.billing.listMemberships({
      cursor: first.cursor,
      limit: 2,
      endedSinceMs: ONLY_LIVE,
      customerId: null,
    });
    const visited = [...first.memberships, ...again.memberships].map(
      (entry) => entry.subscriptionId
    );
    expect(visited.sort()).toEqual(['sub_a', 'sub_b', 'sub_c']);
    expect(again.cursor).toBeNull();
  });

  test('listing while the provider is unreachable throws', async () => {
    const harness = await open();
    harness.setSubscription(SUBSCRIPTION);
    harness.setUnavailable(true);
    await expect(
      harness.billing.listMemberships({
        cursor: null,
        limit: 10,
        endedSinceMs: ONLY_LIVE,
        customerId: null,
      })
    ).rejects.toThrow();
  });
}
