import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { MembershipRepository } from '@libs/billing-shared-ts/membership-repository';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import { transactWith } from './apply-membership-change';
import { reconcileMembershipChange } from './reconcile-membership-change';

export type ReconcileAccountMembershipResult =
  | { readonly kind: 'live' }
  | { readonly kind: 'none' }
  | { readonly kind: 'unavailable' };

type Reading = {
  readonly change: MembershipChange;
  readonly readAtMs: number;
};

type ProviderReadings = {
  readonly live: Reading | null;
  readonly known: readonly Reading[];
};

class ProviderUnavailable extends Error {}

async function fromProvider<T>(
  deps: BillingRouteDeps,
  provider: MembershipBilling,
  read: () => Promise<T>
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    deps.log.error('billing membership refresh: provider unavailable', {
      provider: provider.provider,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    throw new ProviderUnavailable();
  }
}

function ownedBy(
  provider: MembershipBilling,
  customerId: string,
  change: MembershipChange | null
): change is MembershipChange {
  return (
    change !== null &&
    change.provider === provider.provider &&
    change.customerId === customerId
  );
}

async function readProvider(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly customerId: string;
}): Promise<ProviderReadings> {
  const { deps, provider, customerId } = args;
  const liveReadAtMs = deps.clock.now();
  const live = await fromProvider(deps, provider, () =>
    provider.readLiveMembership(customerId)
  );
  const ownLive = ownedBy(provider, customerId, live)
    ? { change: live, readAtMs: liveReadAtMs }
    : null;
  const stored = await new MembershipRepository(
    deps.getSqlClient()
  ).unendedSubscriptionIds(args.accountId, provider.provider);
  const known: Reading[] = [];
  for (const subscriptionId of stored) {
    if (subscriptionId === ownLive?.change.subscriptionId) continue;
    const readAtMs = deps.clock.now();
    const change = await fromProvider(deps, provider, () =>
      provider.readMembership(subscriptionId)
    );
    if (ownedBy(provider, customerId, change)) known.push({ change, readAtMs });
  }
  return { live: ownLive, known };
}

async function project(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly reading: Reading;
}): Promise<boolean> {
  const { deps, provider } = args;
  const { change, readAtMs } = args.reading;
  const reconciliation = await reconcileMembershipChange({
    transact: transactWith(deps.getSqlClient()),
    clock: deps.clock,
    createId: deps.createId,
    provider,
    change,
    readAtMs,
    read: () => provider.readMembership(change.subscriptionId),
    accountHint: args.accountId,
  });
  return reconciliation.kind === 'projected' && reconciliation.applied;
}

export async function reconcileAccountMembership(args: {
  readonly deps: BillingRouteDeps;
  readonly accountId: string;
}): Promise<ReconcileAccountMembershipResult> {
  const { deps, accountId } = args;
  const links = new CustomerLinks(deps.getSqlClient());
  let unavailable = false;
  let live = false;
  let applied = false;
  for (const provider of deps.billing?.byId.values() ?? []) {
    const customerId = await links.customerOf(accountId, provider.provider);
    if (customerId === null) continue;
    let readings: ProviderReadings;
    try {
      readings = await readProvider({ deps, provider, accountId, customerId });
    } catch (error) {
      if (!(error instanceof ProviderUnavailable)) throw error;
      unavailable = true;
      continue;
    }
    for (const reading of readings.known) {
      applied =
        (await project({ deps, provider, accountId, reading })) || applied;
    }
    if (readings.live === null) continue;
    const projected = await project({
      deps,
      provider,
      accountId,
      reading: readings.live,
    });
    applied = projected || applied;
    live = projected || live;
  }
  if (applied) {
    await deps.notifyUser(accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  }
  if (live) return { kind: 'live' };
  return { kind: unavailable ? 'unavailable' : 'none' };
}
