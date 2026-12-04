import type {
  MembershipListing,
  MembershipListPage,
  MembershipListRequest,
} from '@pkgs/billing-root-shared-ts/membership';
import { isMembershipListed } from '@pkgs/billing-root-shared-ts/precedence';
import type { PaddleApi } from './paddle-api';
import { arrayOf, isPaddleSubscription } from './paddle-guards';
import { toMembership } from './paddle-subscription-fields';
import type { PaddleSubscription } from './wire';
import { PADDLE_CUSTOM_DATA } from './wire';

const PADDLE_LIVE_STATUSES = 'active,trialing,past_due';

const PADDLE_LIVE_AND_ENDED_STATUSES = `${PADDLE_LIVE_STATUSES},canceled,paused`;

function listingOf(
  subscription: PaddleSubscription,
  endedSinceMs: number | null
): MembershipListing | null {
  const membership = toMembership(subscription, false);
  if (
    subscription.customer_id.length === 0 ||
    !isMembershipListed(membership, endedSinceMs)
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

export async function listPaddleMemberships(
  api: PaddleApi,
  request: MembershipListRequest
): Promise<MembershipListPage> {
  const query = new URLSearchParams({
    status:
      request.endedSinceMs === null
        ? PADDLE_LIVE_STATUSES
        : PADDLE_LIVE_AND_ENDED_STATUSES,
    order_by: 'id[ASC]',
    per_page: String(request.limit),
  });
  if (request.cursor !== null) query.set('after', request.cursor);
  if (request.customerId !== null) query.set('customer_id', request.customerId);
  const page = await api.request(
    'GET',
    `/subscriptions?${query.toString()}`,
    arrayOf(isPaddleSubscription)
  );
  const last = page.data.at(-1);
  return {
    memberships: page.data.flatMap((subscription) => {
      const listing = listingOf(subscription, request.endedSinceMs);
      return listing === null ? [] : [listing];
    }),
    cursor:
      page.meta?.pagination?.has_more === true && last !== undefined
        ? last.id
        : null,
  };
}
