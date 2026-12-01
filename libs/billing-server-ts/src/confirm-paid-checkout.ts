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

export async function confirmPaidCheckout(args: {
  readonly deps: BillingRouteDeps;
  readonly provider: MembershipBilling;
  readonly accountId: string;
  readonly sessionId: string;
}): Promise<ConfirmPaidCheckoutResult> {
  const { deps, provider, accountId, sessionId } = args;
  let paid: Awaited<ReturnType<MembershipBilling['readPaidCheckout']>>;
  const readAtMs = deps.clock.now();
  try {
    paid = await provider.readPaidCheckout(sessionId);
  } catch (error) {
    deps.log.error('billing checkout return: provider unavailable', {
      provider: provider.provider,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    return { kind: 'unavailable' };
  }
  if (paid === null) return { kind: 'unknown' };
  if (paid.accountId !== null && paid.accountId !== accountId) {
    return { kind: 'taken' };
  }
  if (!isMembershipLive(paid.change.membership.status)) {
    return { kind: 'unknown' };
  }
  const sql = deps.getSqlClient();
  const links = new CustomerLinks(sql);
  const held = await links.customerOf(accountId, provider.provider);
  if (held !== null && held !== paid.change.customerId) {
    return { kind: 'taken' };
  }
  const owner = await links.accountOf(
    provider.provider,
    paid.change.customerId
  );
  if (owner !== null && owner !== accountId) return { kind: 'taken' };
  if (held === null) {
    const outcome = await sql.transaction((tx) =>
      new CustomerLinks(tx).link({
        accountId,
        provider: provider.provider,
        customerId: paid.change.customerId,
        now: () => deps.clock.now(),
        createId: deps.createId,
      })
    );
    if (outcome.kind === 'taken') return { kind: 'taken' };
    if (
      outcome.kind === 'already' &&
      outcome.customerId !== paid.change.customerId
    ) {
      return { kind: 'taken' };
    }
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
    read: () => provider.readMembership(paid.change.subscriptionId),
  });
  if (applied) {
    await deps.notifyUser(accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  }
  return { kind: 'confirmed' };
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
