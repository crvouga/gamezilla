import type {
  MembershipListing,
  MembershipListPage,
  MembershipListRequest,
} from '@pkgs/billing-root-shared-ts/membership';
import { isMembershipListed } from '@pkgs/billing-root-shared-ts/precedence';
import type Stripe from 'stripe';
import {
  asRecord,
  readId,
  readString,
  toMembership,
} from './stripe-subscription-fields';

export const STRIPE_ACCOUNT_METADATA_KEY = 'accountId';

function listingOf(
  subscription: Stripe.Subscription,
  endedSinceMs: number | null
): MembershipListing | null {
  const record = asRecord(subscription);
  if (record === null) return null;
  const membership = toMembership(record, false);
  const customerId = readId(record, 'customer');
  if (customerId === null || !isMembershipListed(membership, endedSinceMs))
    return null;
  const metadata = asRecord(record['metadata']);
  return {
    subscriptionId: subscription.id,
    customerId,
    accountId:
      metadata === null
        ? null
        : readString(metadata, STRIPE_ACCOUNT_METADATA_KEY),
    membership,
  };
}

export async function listStripeMemberships(
  stripe: Stripe,
  request: MembershipListRequest
): Promise<MembershipListPage> {
  const page = await stripe.subscriptions.list({
    limit: request.limit,
    ...(request.customerId === null ? {} : { customer: request.customerId }),
    ...(request.endedSinceMs === null ? {} : { status: 'all' as const }),
    ...(request.cursor === null ? {} : { starting_after: request.cursor }),
  });
  const last = page.data.at(-1);
  return {
    memberships: page.data.flatMap((subscription) => {
      const listing = listingOf(subscription, request.endedSinceMs);
      return listing === null ? [] : [listing];
    }),
    cursor: page.has_more && last !== undefined ? last.id : null,
  };
}
