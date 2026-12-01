import { expect, test } from 'bun:test';
import { CONTRACT_EXPECTED } from './contract-fixtures';
import type {
  ContractSubscription,
  MembershipBillingContractHarness,
} from './membership-contract-harness';

const SUBSCRIPTION: ContractSubscription = {
  id: 'sub_contract',
  customerId: 'cus_contract',
  priceKey: 'subscription_monthly',
  situation: 'active',
};

async function listEverything(
  harness: MembershipBillingContractHarness,
  limit: number
) {
  const listed = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const read = await harness.billing.listLiveMemberships({ cursor, limit });
    expect(read.memberships.length).toBeLessThanOrEqual(limit);
    listed.push(...read.memberships);
    cursor = read.cursor;
    if (cursor === null) return listed;
  }
  throw new Error('listing never finished');
}

export function describeListing(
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

  test('listing leaves out memberships that ended', async () => {
    const harness = await open();
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_over',
      situation: 'canceled_immediately',
    });
    expect(await listEverything(harness, 10)).toEqual([]);
  });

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
    const first = await harness.billing.listLiveMemberships({
      cursor: null,
      limit: 2,
    });
    const again = await harness.billing.listLiveMemberships({
      cursor: first.cursor,
      limit: 2,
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
      harness.billing.listLiveMemberships({ cursor: null, limit: 10 })
    ).rejects.toThrow();
  });
}
