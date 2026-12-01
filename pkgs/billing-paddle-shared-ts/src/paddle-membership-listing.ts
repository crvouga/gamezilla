import type {
  MembershipListing,
  MembershipListPage,
  MembershipListRequest,
} from '@pkgs/billing-root-shared-ts/membership';
import { isMembershipLive } from '@pkgs/billing-root-shared-ts/precedence';
import type { PaddleApi } from './paddle-api';
import { toMembership } from './paddle-subscription-fields';
import type { PaddleSubscription } from './wire';
import { PADDLE_CUSTOM_DATA } from './wire';

const PADDLE_LIVE_STATUSES = 'active,trialing,past_due';

function listingOf(subscription: PaddleSubscription): MembershipListing | null {
  const membership = toMembership(subscription, false);
  if (
    subscription.customer_id.length === 0 ||
    !isMembershipLive(membership.status)
  )
    return null;
  const accountId =
    subscription.custom_data?.[PADDLE_CUSTOM_DATA.accountId] ?? null;
  return {
    subscriptionId: subscription.id,
    customerId: subscription.customer_id,
    accountId:
      typeof accountId === 'string' && accountId.length > 0 ? accountId : null,
    membership,
  };
}

export async function listLivePaddleMemberships(
  api: PaddleApi,
  request: MembershipListRequest
): Promise<MembershipListPage> {
  const query = new URLSearchParams({
    status: PADDLE_LIVE_STATUSES,
    order_by: 'id[ASC]',
    per_page: String(request.limit),
  });
  if (request.cursor !== null) query.set('after', request.cursor);
  const page = await api.request<readonly PaddleSubscription[]>(
    'GET',
    `/subscriptions?${query.toString()}`
  );
  const last = page.data.at(-1);
  return {
    memberships: page.data.flatMap((subscription) => {
      const listing = listingOf(subscription);
      return listing === null ? [] : [listing];
    }),
    cursor:
      page.meta?.pagination?.has_more === true && last !== undefined
        ? last.id
        : null,
  };
}
