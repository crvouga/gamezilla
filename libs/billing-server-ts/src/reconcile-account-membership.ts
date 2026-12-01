import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import { transactWith } from './apply-membership-change';
import {
  notifyReconciled,
  reconcileMembershipChange,
} from './reconcile-membership-change';

export type ReconcileAccountMembershipResult =
  | { readonly kind: 'live' }
  | { readonly kind: 'none' }
  | { readonly kind: 'unavailable' };

type ProviderReading =
  | { readonly kind: 'live'; readonly change: MembershipChange }
  | { readonly kind: 'none' }
  | { readonly kind: 'unavailable' };

async function readProvider(
  deps: BillingRouteDeps,
  provider: MembershipBilling,
  customerId: string
): Promise<ProviderReading> {
  try {
    const change = await provider.readLiveMembership(customerId);
    const ownLiveChange =
      change !== null &&
      change.provider === provider.provider &&
      change.customerId === customerId;
    return ownLiveChange ? { kind: 'live', change } : { kind: 'none' };
  } catch (error) {
    deps.log.error('billing membership refresh: provider unavailable', {
      provider: provider.provider,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    return { kind: 'unavailable' };
  }
}

export async function reconcileAccountMembership(args: {
  readonly deps: BillingRouteDeps;
  readonly accountId: string;
}): Promise<ReconcileAccountMembershipResult> {
  const { deps, accountId } = args;
  const sql = deps.getSqlClient();
  const links = new CustomerLinks(sql);
  let unavailable = false;
  for (const provider of deps.billing?.byId.values() ?? []) {
    const customerId = await links.customerOf(accountId, provider.provider);
    if (customerId === null) continue;
    const reading = await readProvider(deps, provider, customerId);
    if (reading.kind === 'unavailable') unavailable = true;
    if (reading.kind !== 'live') continue;
    const { change } = reading;
    const reconciliation = await reconcileMembershipChange({
      transact: transactWith(sql),
      clock: deps.clock,
      createId: deps.createId,
      provider,
      change,
      read: () => provider.readMembership(change.subscriptionId),
      accountHint: accountId,
    });
    await notifyReconciled(deps.notifyUser, reconciliation);
    if (reconciliation.kind === 'projected' && reconciliation.applied)
      return { kind: 'live' };
  }
  return { kind: unavailable ? 'unavailable' : 'none' };
}
