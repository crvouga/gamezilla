import type { Membership, MembershipStatus } from './membership';
import type { PlusMembershipOffer } from './offer';

export const CONTRACT_NOW_MS = 1_800_000_000_000;

const DAY_MS = 24 * 60 * 60 * 1000;

export const CONTRACT_RETURN_URL = 'https://app.test/more/billing';

export function checkoutInput(accountId: string, customerId: string | null) {
  return {
    accountId,
    customerId,
    email: `${accountId}@people.test`,
    returnUrl: CONTRACT_RETURN_URL,
  };
}

export const CONTRACT_PERIOD_END_MS = CONTRACT_NOW_MS + 7 * DAY_MS;

export const CONTRACT_ENDED_AT_MS = CONTRACT_NOW_MS - DAY_MS;

export type ContractSituation =
  | 'trialing'
  | 'active'
  | 'canceling'
  | 'renewal_failed'
  | 'retries_exhausted'
  | 'ended_at_period_end'
  | 'canceled_immediately'
  | 'first_payment_incomplete'
  | 'first_payment_expired'
  | 'paused';

export const CONTRACT_SITUATIONS: readonly ContractSituation[] = [
  'trialing',
  'active',
  'canceling',
  'renewal_failed',
  'retries_exhausted',
  'ended_at_period_end',
  'canceled_immediately',
  'first_payment_incomplete',
  'first_payment_expired',
  'paused',
];

function membership(
  status: MembershipStatus,
  periodEndMs: number,
  endsAtPeriodEnd = false
): Membership {
  return { status, periodEndMs, endsAtPeriodEnd };
}

export const CONTRACT_EXPECTED: Readonly<
  Record<ContractSituation, Membership>
> = {
  trialing: membership('trialing', CONTRACT_PERIOD_END_MS),
  active: membership('active', CONTRACT_PERIOD_END_MS),
  canceling: membership('active', CONTRACT_PERIOD_END_MS, true),
  renewal_failed: membership('delinquent', CONTRACT_PERIOD_END_MS),
  retries_exhausted: membership('ended', CONTRACT_PERIOD_END_MS),
  ended_at_period_end: membership('ended', CONTRACT_PERIOD_END_MS),
  canceled_immediately: membership('ended', CONTRACT_ENDED_AT_MS),
  first_payment_incomplete: membership('incomplete', CONTRACT_PERIOD_END_MS),
  first_payment_expired: membership('ended', CONTRACT_PERIOD_END_MS),
  paused: membership('ended', CONTRACT_PERIOD_END_MS),
};

export const CONTRACT_OFFER: PlusMembershipOffer = {
  product: {
    catalogProductId: 'subscription',
    name: 'Unlimited',
    description: 'Contract product',
  },
  prices: {
    subscription_monthly: {
      key: 'subscription_monthly',
      catalogPriceId: 'subscription_monthly',
      unitAmount: 700,
      currency: 'usd',
      interval: 'month',
      trialPeriodDays: 7,
      currencyOptions: {},
    },
    subscription_yearly: {
      key: 'subscription_yearly',
      catalogPriceId: 'subscription_yearly',
      unitAmount: 6000,
      currency: 'usd',
      interval: 'year',
      trialPeriodDays: 7,
      currencyOptions: {},
    },
  },
  defaultPriceKey: 'subscription_monthly',
  switchablePriceKeys: ['subscription_monthly', 'subscription_yearly'],
  portal: {
    defaultReturnUrlPath: '/more/billing',
    businessProfileHeadline: 'Contract Unlimited',
    cancellationReasons: ['too_expensive', 'other'],
  },
  callbackPath: '/api/billing/callback',
  callbackDescription: 'Contract membership callbacks',
};
