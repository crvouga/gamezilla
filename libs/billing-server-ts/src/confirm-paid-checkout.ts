import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { isMembershipLive } from '@pkgs/billing-root-shared-ts/precedence';
import type { Reconcile } from '@pkgs/notification-adapter-shared-ts/notification-route';
import {
  applyCurrentMembership,
  transactWith,
} from './apply-membership-change';

export type ConfirmPaidCheckoutResult =
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'taken' }
  | { readonly kind: 'unavailable' };

type PaidCheckout = NonNullable<
  Awaited<ReturnType<MembershipBilling['readPaidCheckout']>>
>;

type PaidCheckoutRead =
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'read'; readonly paid: PaidCheckout | null };

type CustomerLinkState = 'taken' | 'held' | 'unheld';

type SqlClient = ReturnType<BillingRouteDeps['getSqlClient']>;

async function readPaidCheckout(
  deps: BillingRouteDeps,
  provider: MembershipBilling,
  sessionId: string
): Promise<PaidCheckoutRead> {
  try {
    return { kind: 'read', paid: await provider.readPaidCheckout(sessionId) };
  } catch (error) {
    deps.log.error('billing checkout return: provider unavailable', {
      provider: provider.provider,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    return { kind: 'unavailable' };
  }
}

function rejectUnsettledCheckout(
  paid: PaidCheckout,
  accountId: string
): ConfirmPaidCheckoutResult | null {
  if (paid.accountId !== null && paid.accountId !== accountId) {
    return { kind: 'taken' };
  }
  if (!isMembershipLive(paid.change.membership.status)) {
    return { kind: 'unknown' };
  }
  return null;
}

async function customerLinkState(
  links: CustomerLinks,
  provider: MembershipBilling,
  accountId: string,
  customerId: string
): Promise<CustomerLinkState> {
  const held = await links.customerOf(accountId, provider.provider);
  if (held !== null && held !== customerId) return 'taken';
  const owner = await links.accountOf(provider.provider, customerId);
  if (owner !== null && owner !== accountId) return 'taken';
  return held === null ? 'unheld' : 'held';
}

async function linkUnheldCustomer(args: {
  readonly deps: BillingRouteDeps;
  readonly sql: SqlClient;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly customerId: string;
}): Promise<boolean> {
  const { deps, sql, provider, accountId, customerId } = args;
  const outcome = await sql.transaction((tx) =>
    new CustomerLinks(tx).link({
      accountId,
      provider: provider.provider,
      customerId,
      now: () => deps.clock.now(),
      createId: deps.createId,
    })
  );
  if (outcome.kind === 'taken') return true;
  return outcome.kind === 'already' && outcome.customerId !== customerId;
}

async function settlePaidCheckout(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly paid: PaidCheckout;
  readonly readAtMs: number;
}): Promise<ConfirmPaidCheckoutResult> {
  const { deps, provider, accountId, paid, readAtMs } = args;
  const { customerId, subscriptionId } = paid.change;
  const sql = deps.getSqlClient();
  const state = await customerLinkState(
    new CustomerLinks(sql),
    provider,
    accountId,
    customerId
  );
  if (state === 'taken') return { kind: 'taken' };
  if (state === 'unheld') {
    const taken = await linkUnheldCustomer({
      deps,
      sql,
      provider,
      accountId,
      customerId,
    });
    if (taken) return { kind: 'taken' };
    await deps.notifyUser(accountId, 'billing:customer', [
      'auth_external_accounts',
    ]);
  }
  const applied = await applyCurrentMembership({
    transact: transactWith(sql),
    clock: deps.clock,
    accountId,
    change: paid.change,
    readAtMs,
    read: () => provider.readMembership(subscriptionId),
  });
  if (applied) {
    await deps.notifyUser(accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  }
  return { kind: 'confirmed' };
}

export async function confirmPaidCheckout(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly sessionId: string;
}): Promise<ConfirmPaidCheckoutResult> {
  const { deps, provider, accountId, sessionId } = args;
  const readAtMs = deps.clock.now();
  const read = await readPaidCheckout(deps, provider, sessionId);
  if (read.kind === 'unavailable') return { kind: 'unavailable' };
  if (read.paid === null) return { kind: 'unknown' };
  const rejection = rejectUnsettledCheckout(read.paid, accountId);
  if (rejection !== null) return rejection;
  return await settlePaidCheckout({
    deps,
    provider,
    accountId,
    paid: read.paid,
    readAtMs,
  });
}

export type CheckoutReturnHint = {
  readonly request: Request;
  readonly provider: MembershipBilling;
  readonly sessionId: string;
};

export type ReconcileCheckoutReturn = Reconcile<
  CheckoutReturnHint,
  ConfirmPaidCheckoutResult
>;

export function reconcileCheckoutReturn(
  deps: BillingRouteDeps
): ReconcileCheckoutReturn {
  return async ({ request, provider, sessionId }) => {
    const auth = await deps.requireAuth(deps.getSqlClient(), request);
    return await confirmPaidCheckout({
      deps,
      provider,
      accountId: auth.accountId,
      sessionId,
    });
  };
}
