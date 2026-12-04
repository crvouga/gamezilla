import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { MembershipRepository } from '@libs/billing-shared-ts/membership-repository';
import { readBillingGracePeriodMs } from '@libs/permissions-shared-ts/read-access';
import type {
  MembershipBilling,
  MembershipChange,
  MembershipListPage,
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

const MEMBERSHIPS_PER_CUSTOMER_PAGE = 100;
const MAX_MEMBERSHIP_PAGES = 10_000;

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
  const unrecorded = await readEndedMemberships({
    ...args,
    skip: new Set([
      ...stored,
      ...(ownLive === null ? [] : [ownLive.change.subscriptionId]),
    ]),
  });
  return { live: ownLive, known: [...known, ...unrecorded] };
}

async function readEndedMemberships(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly customerId: string;
  readonly skip: ReadonlySet<string>;
}): Promise<readonly Reading[]> {
  const { deps, provider, customerId } = args;
  const endedSinceMs =
    deps.clock.now() - (await readBillingGracePeriodMs(deps.getSqlClient()));
  const readings: Reading[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < MAX_MEMBERSHIP_PAGES; pages++) {
    const page: MembershipListPage = await fromProvider(deps, provider, () =>
      provider.listMemberships({
        cursor,
        limit: MEMBERSHIPS_PER_CUSTOMER_PAGE,
        endedSinceMs,
        customerId,
      })
    );
    for (const listing of page.memberships) {
      if (args.skip.has(listing.subscriptionId)) continue;
      const readAtMs = deps.clock.now();
      const change = await fromProvider(deps, provider, () =>
        provider.readMembership(listing.subscriptionId)
      );
      if (ownedBy(provider, customerId, change))
        readings.push({ change, readAtMs });
    }
    cursor = page.cursor;
    if (cursor === null) return readings;
  }
  throw new Error('the provider never finished listing memberships');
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

type ProviderOutcome = {
  readonly live: boolean;
  readonly applied: boolean;
  readonly unavailable: boolean;
};

const NOT_LINKED: ProviderOutcome = {
  live: false,
  applied: false,
  unavailable: false,
};

const UNAVAILABLE: ProviderOutcome = {
  live: false,
  applied: false,
  unavailable: true,
};

async function projectKnown(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly readings: readonly Reading[];
}): Promise<boolean> {
  const { deps, provider, accountId, readings } = args;
  let applied = false;
  for (const reading of readings) {
    const projected = await project({ deps, provider, accountId, reading });
    applied = projected || applied;
  }
  return applied;
}

async function reconcileProvider(args: {
  readonly deps: BillingRouteDeps;
  readonly links: CustomerLinks;
  readonly provider: MembershipBilling;
  readonly accountId: string;
}): Promise<ProviderOutcome> {
  const { deps, links, provider, accountId } = args;
  const customerId = await links.customerOf(accountId, provider.provider);
  if (customerId === null) return NOT_LINKED;
  let readings: ProviderReadings;
  try {
    readings = await readProvider({ deps, provider, accountId, customerId });
  } catch (error) {
    if (!(error instanceof ProviderUnavailable)) throw error;
    return UNAVAILABLE;
  }
  const appliedKnown = await projectKnown({
    deps,
    provider,
    accountId,
    readings: readings.known,
  });
  if (readings.live === null) {
    return { live: false, applied: appliedKnown, unavailable: false };
  }
  const projected = await project({
    deps,
    provider,
    accountId,
    reading: readings.live,
  });
  return {
    live: projected,
    applied: projected || appliedKnown,
    unavailable: false,
  };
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
    const outcome = await reconcileProvider({
      deps,
      links,
      provider,
      accountId,
    });
    unavailable = unavailable || outcome.unavailable;
    live = live || outcome.live;
    applied = applied || outcome.applied;
  }
  if (applied) {
    await deps.notifyUser(accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  }
  if (live) return { kind: 'live' };
  return { kind: unavailable ? 'unavailable' : 'none' };
}
