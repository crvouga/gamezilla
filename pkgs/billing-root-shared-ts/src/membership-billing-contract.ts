import { describe, expect, test } from 'bun:test';
import type { ContractSituation } from './contract-fixtures';
import {
  CONTRACT_EXPECTED,
  CONTRACT_PERIOD_END_MS,
  CONTRACT_SITUATIONS,
} from './contract-fixtures';
import type { StartCheckoutResult } from './membership';
import type {
  ContractCallbackKind,
  ContractSignature,
  ContractSubscription,
  MembershipBillingContractHarness,
} from './membership-contract-harness';
import { describeListing } from './membership-listing-contract';
import { isMembershipProviderId } from './providers';

const RETURN_URL = 'https://app.test/more/billing';

function checkoutInput(accountId: string, customerId: string | null) {
  return {
    accountId,
    customerId,
    email: `${accountId}@people.test`,
    returnUrl: RETURN_URL,
  };
}

function assertAbsoluteUrl(url: string): void {
  expect(url.length).toBeGreaterThan(0);
  expect(['http:', 'https:']).toContain(new URL(url).protocol);
}

async function changeOf(
  harness: MembershipBillingContractHarness,
  subscription: ContractSubscription,
  kind: ContractCallbackKind = 'subscription_changed'
) {
  harness.setSubscription(subscription);
  const result = await harness.billing.readCallback(
    await harness.callback({
      subscriptionId: subscription.id,
      kind,
      signature: 'valid',
    })
  );
  if (result.kind !== 'membership') {
    throw new Error(`expected a membership change, got ${result.kind}`);
  }
  return result;
}

function opened(result: StartCheckoutResult) {
  if (result.kind !== 'checkout') {
    throw new Error(`expected a checkout, got ${result.kind}`);
  }
  return result;
}

function describeSessions(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('the provider id is a lowercase slug', async () => {
    const { billing } = await open();
    expect(isMembershipProviderId(billing.provider)).toBe(true);
  });

  test('checkout mints a customer when the account has none', async () => {
    const { billing } = await open();
    const result = opened(
      await billing.startCheckout(checkoutInput('acct-1', null))
    );
    expect(result.customerId.length).toBeGreaterThan(0);
    assertAbsoluteUrl(result.url);
  });

  test('checkout keeps the customer already linked to the account', async () => {
    const { billing } = await open();
    const first = await billing.startCheckout(checkoutInput('acct-1', null));
    const again = await billing.startCheckout(
      checkoutInput('acct-1', first.customerId)
    );
    expect(again.customerId).toBe(first.customerId);
  });

  test('different accounts get different customers', async () => {
    const { billing } = await open();
    const a = await billing.startCheckout(checkoutInput('acct-a', null));
    const b = await billing.startCheckout(checkoutInput('acct-b', null));
    expect(a.customerId).not.toBe(b.customerId);
  });

  test('the portal opens for a linked customer', async () => {
    const { billing } = await open();
    const checkout = await billing.startCheckout(checkoutInput('acct-1', null));
    const portal = await billing.openPortal({
      accountId: 'acct-1',
      customerId: checkout.customerId,
      returnUrl: RETURN_URL,
    });
    assertAbsoluteUrl(portal.url);
  });
}

function describeOneCheckout(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('checkout again while one is open hands back that checkout', async () => {
    const { billing } = await open();
    const first = opened(
      await billing.startCheckout(checkoutInput('acct-1', null))
    );
    const again = opened(
      await billing.startCheckout(checkoutInput('acct-1', first.customerId))
    );
    expect(again.url).toBe(first.url);
  });

  test('checkout for a customer with a live membership opens none', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_paid_unconfirmed',
      customerId: first.customerId,
      situation: 'trialing',
    });
    const again = await harness.billing.startCheckout(
      checkoutInput('acct-1', first.customerId)
    );
    if (again.kind !== 'live_membership') throw new Error(again.kind);
    expect(again.customerId).toBe(first.customerId);
    expect(again.change).toMatchObject({
      provider: harness.billing.provider,
      customerId: first.customerId,
      subscriptionId: 'sub_paid_unconfirmed',
      membership: CONTRACT_EXPECTED.trialing,
    });
  });

  test('an ended membership does not stop a new checkout', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_ended',
      customerId: first.customerId,
      situation: 'canceled_immediately',
    });
    const again = opened(
      await harness.billing.startCheckout(
        checkoutInput('acct-1', first.customerId)
      )
    );
    assertAbsoluteUrl(again.url);
  });
}

function describeClosingCheckouts(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('closing checkouts leaves none open: the next checkout is a new one', async () => {
    const { billing } = await open();
    const first = opened(
      await billing.startCheckout(checkoutInput('acct-1', null))
    );
    expect(await billing.closeCheckouts(first.customerId)).toBeNull();
    const again = opened(
      await billing.startCheckout(checkoutInput('acct-1', first.customerId))
    );
    assertAbsoluteUrl(again.url);
    expect(again.url).not.toBe(first.url);
  });

  test('closing checkouts reports a live membership the app may not know', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_paid_elsewhere',
      customerId: first.customerId,
      situation: 'active',
    });
    expect(
      await harness.billing.closeCheckouts(first.customerId)
    ).toMatchObject({
      provider: harness.billing.provider,
      customerId: first.customerId,
      subscriptionId: 'sub_paid_elsewhere',
      membership: CONTRACT_EXPECTED.active,
    });
  });

  test('closing checkouts at an unreachable provider throws', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setUnavailable(true);
    await expect(
      harness.billing.closeCheckouts(first.customerId)
    ).rejects.toThrow();
  });
}

function describeLiveMembership(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('a customer with a live membership reads it without any notification', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_paid_unannounced',
      customerId: first.customerId,
      situation: 'trialing',
    });
    expect(
      await harness.billing.readLiveMembership(first.customerId)
    ).toMatchObject({
      provider: harness.billing.provider,
      customerId: first.customerId,
      subscriptionId: 'sub_paid_unannounced',
      membership: CONTRACT_EXPECTED.trialing,
    });
  });

  test('a customer whose membership ended reads none', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setSubscription({
      ...SUBSCRIPTION,
      id: 'sub_over',
      customerId: first.customerId,
      situation: 'ended_at_period_end',
    });
    expect(
      await harness.billing.readLiveMembership(first.customerId)
    ).toBeNull();
  });

  test('reading a live membership leaves the open checkout in place', async () => {
    const { billing } = await open();
    const first = opened(
      await billing.startCheckout(checkoutInput('acct-1', null))
    );
    expect(await billing.readLiveMembership(first.customerId)).toBeNull();
    const again = opened(
      await billing.startCheckout(checkoutInput('acct-1', first.customerId))
    );
    expect(again.url).toBe(first.url);
  });

  test('reading a live membership at an unreachable provider throws', async () => {
    const harness = await open();
    const first = await harness.billing.startCheckout(
      checkoutInput('acct-1', null)
    );
    harness.setUnavailable(true);
    await expect(
      harness.billing.readLiveMembership(first.customerId)
    ).rejects.toThrow();
  });
}

const SUBSCRIPTION: ContractSubscription = {
  id: 'sub_contract',
  customerId: 'cus_contract',
  priceKey: 'subscription_monthly',
  situation: 'active',
};

function describeAuthenticity(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  const rejected: readonly ContractSignature[] = [
    'missing',
    'wrong_secret',
    'tampered',
    'stale',
  ];
  for (const signature of rejected) {
    test(`a ${signature} signature is unverified`, async () => {
      const harness = await open();
      harness.setSubscription(SUBSCRIPTION);
      const result = await harness.billing.readCallback(
        await harness.callback({
          subscriptionId: SUBSCRIPTION.id,
          kind: 'subscription_changed',
          signature,
        })
      );
      expect(result.kind).toBe('unverified');
    });
  }

  test('an event about something else is ignored', async () => {
    const harness = await open();
    harness.setSubscription(SUBSCRIPTION);
    const result = await harness.billing.readCallback(
      await harness.callback({
        subscriptionId: SUBSCRIPTION.id,
        kind: 'unrelated',
        signature: 'valid',
      })
    );
    expect(result.kind).toBe('ignored');
  });
}

function describeSituationProjection(
  open: () => Promise<MembershipBillingContractHarness>,
  situation: ContractSituation,
  reason: string | undefined
): void {
  if (reason !== undefined) {
    test(`${situation} cannot arise: ${reason}`, () => {
      expect(reason.trim().length).toBeGreaterThan(0);
    });
    return;
  }
  test(`${situation} reports ${CONTRACT_EXPECTED[situation].status}`, async () => {
    const harness = await open();
    const change = await changeOf(harness, { ...SUBSCRIPTION, situation });
    expect(change.provider).toBe(harness.billing.provider);
    expect(change.customerId).toBe(SUBSCRIPTION.customerId);
    expect(change.subscriptionId).toBe(SUBSCRIPTION.id);
    expect(change.offerPriceKey).toBe('subscription_monthly');
    expect(change.membership).toEqual(CONTRACT_EXPECTED[situation]);
  });
}

function describeProjection(
  open: () => Promise<MembershipBillingContractHarness>,
  unreachable: ContractUnreachable
): void {
  for (const situation of CONTRACT_SITUATIONS) {
    describeSituationProjection(open, situation, unreachable[situation]);
  }
  describeCallbackProjection(open);
}

function describeCallbackProjection(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('a paused-subscription callback reports it ended', async () => {
    const harness = await open();
    const change = await changeOf(
      harness,
      { ...SUBSCRIPTION, situation: 'paused' },
      'subscription_paused'
    );
    expect(change.membership).toEqual(CONTRACT_EXPECTED.paused);
  });

  test('a resumed-subscription callback reports it live', async () => {
    const harness = await open();
    const change = await changeOf(
      harness,
      { ...SUBSCRIPTION, situation: 'active' },
      'subscription_resumed'
    );
    expect(change.membership).toEqual(CONTRACT_EXPECTED.active);
  });

  test('an ended-subscription callback reports it ended', async () => {
    const harness = await open();
    const change = await changeOf(
      harness,
      { ...SUBSCRIPTION, situation: 'canceled_immediately' },
      'subscription_ended'
    );
    expect(change.membership).toEqual(CONTRACT_EXPECTED.canceled_immediately);
  });

  test('a switched price reports its offer key', async () => {
    const harness = await open();
    const change = await changeOf(harness, {
      ...SUBSCRIPTION,
      priceKey: 'subscription_yearly',
    });
    expect(change.offerPriceKey).toBe('subscription_yearly');
  });

  test('a price outside the offer reports no key', async () => {
    const harness = await open();
    const change = await changeOf(harness, { ...SUBSCRIPTION, priceKey: null });
    expect(change.offerPriceKey).toBeNull();
  });
}

function describeDelivery(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  describeLateDelivery(open);
  describeRetriedDelivery(open);
}

function describeLateDelivery(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('a late, stale delivery reports the current state', async () => {
    const harness = await open();
    harness.setSubscription({ ...SUBSCRIPTION, situation: 'trialing' });
    const stale = await harness.callback({
      subscriptionId: SUBSCRIPTION.id,
      kind: 'subscription_changed',
      signature: 'valid',
    });
    harness.setSubscription({
      ...SUBSCRIPTION,
      situation: 'canceled_immediately',
    });
    const result = await harness.billing.readCallback(stale);
    if (result.kind !== 'membership') throw new Error(result.kind);
    expect(result.membership).toEqual(CONTRACT_EXPECTED.canceled_immediately);
  });

  test('an ended callback is final even when a re-read still reads live', async () => {
    const harness = await open();
    const change = await changeOf(
      harness,
      { ...SUBSCRIPTION, situation: 'active' },
      'subscription_ended'
    );
    expect(change.membership).toEqual({
      status: 'ended',
      periodEndMs: CONTRACT_PERIOD_END_MS,
      endsAtPeriodEnd: false,
    });
  });
}

function describeRetriedDelivery(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('a callback about a subscription the provider does not know is ignored', async () => {
    const harness = await open();
    const result = await harness.billing.readCallback(
      await harness.callback({
        subscriptionId: 'sub_unknown',
        kind: 'subscription_changed',
        signature: 'valid',
      })
    );
    expect(result.kind).toBe('ignored');
  });

  test('an unreachable provider throws, so the delivery is retried', async () => {
    const harness = await open();
    harness.setSubscription(SUBSCRIPTION);
    const callback = await harness.callback({
      subscriptionId: SUBSCRIPTION.id,
      kind: 'subscription_changed',
      signature: 'valid',
    });
    harness.setUnavailable(true);
    await expect(harness.billing.readCallback(callback)).rejects.toThrow();
    harness.setUnavailable(false);
    const retried = await harness.billing.readCallback(callback);
    expect(retried.kind).toBe('membership');
  });

  test('a duplicate delivery reports the same change', async () => {
    const harness = await open();
    harness.setSubscription(SUBSCRIPTION);
    const callback = await harness.callback({
      subscriptionId: SUBSCRIPTION.id,
      kind: 'subscription_changed',
      signature: 'valid',
    });
    const first = await harness.billing.readCallback(callback);
    const second = await harness.billing.readCallback(callback);
    expect(second).toEqual(first);
  });
}

function describeRecheck(
  open: () => Promise<MembershipBillingContractHarness>
): void {
  test('a re-check reports what a callback about it reports', async () => {
    const harness = await open();
    const change = await changeOf(harness, SUBSCRIPTION);
    const { kind: _kind, ...reported } = change;
    expect(await harness.billing.readMembership(SUBSCRIPTION.id)).toEqual(
      reported
    );
  });

  test('a re-check of a subscription the provider does not know is null', async () => {
    const harness = await open();
    expect(await harness.billing.readMembership('sub_unknown')).toBeNull();
  });

  test('a re-check while the provider is unreachable throws', async () => {
    const harness = await open();
    harness.setSubscription(SUBSCRIPTION);
    harness.setUnavailable(true);
    await expect(
      harness.billing.readMembership(SUBSCRIPTION.id)
    ).rejects.toThrow();
  });
}

export type ContractUnreachable = Readonly<
  Partial<Record<ContractSituation, string>>
>;

export function describeMembershipBillingContract(
  name: string,
  open: () => Promise<MembershipBillingContractHarness>,
  options: { readonly unreachable?: ContractUnreachable } = {}
): void {
  describe(`${name} satisfies the membership contract`, () => {
    describe('sessions', () => describeSessions(open));
    describe('one checkout at a time', () => describeOneCheckout(open));
    describe('closing checkouts before a switch', () =>
      describeClosingCheckouts(open));
    describe('reading a live membership', () => describeLiveMembership(open));
    describe('authenticity', () => describeAuthenticity(open));
    describe('projection', () =>
      describeProjection(open, options.unreachable ?? {}));
    describe('delivery', () => describeDelivery(open));
    describe('re-check', () => describeRecheck(open));
    describe('listing live memberships', () => describeListing(open));
  });
}
