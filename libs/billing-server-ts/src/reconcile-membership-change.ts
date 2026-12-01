import { isGuestUser } from '@libs/auth-shared-ts/anon-user-service';
import type { BillingNotify } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { Transact } from './apply-membership-change';
import { applyCurrentMembership } from './apply-membership-change';
import { settleClosedCustomer } from './settle-deleted-payments';

export type MembershipReconciliation =
  | { readonly kind: 'settled' }
  | { readonly kind: 'unowned' }
  | {
      readonly kind: 'projected';
      readonly accountId: string;
      readonly linked: boolean;
      readonly applied: boolean;
    };

export type ReconcileMembershipChangeArgs = {
  readonly transact: Transact;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly provider: MembershipBilling;
  readonly change: MembershipChange;
  readonly readAtMs: number;
  readonly read: () => Promise<MembershipChange | null>;
  readonly accountHint: string | null;
};

async function linkHintedAccount(
  tx: SqlTx,
  args: ReconcileMembershipChangeArgs & { readonly accountId: string }
): Promise<boolean> {
  if ((await isGuestUser(tx, args.accountId)) === null) return false;
  const outcome = await new CustomerLinks(tx).link({
    accountId: args.accountId,
    provider: args.provider.provider,
    customerId: args.change.customerId,
    now: () => args.clock.now(),
    createId: args.createId,
  });
  return outcome.kind === 'linked';
}

async function ownerOf(
  args: ReconcileMembershipChangeArgs
): Promise<{ readonly accountId: string; readonly linked: boolean } | null> {
  const known = await args.transact((tx) =>
    new CustomerLinks(tx).accountOf(
      args.provider.provider,
      args.change.customerId
    )
  );
  if (known !== null) return { accountId: known, linked: false };
  const hint = args.accountHint;
  if (hint === null) return null;
  const linked = await args.transact((tx) =>
    linkHintedAccount(tx, { ...args, accountId: hint })
  );
  return linked ? { accountId: hint, linked: true } : null;
}

export async function reconcileMembershipChange(
  args: ReconcileMembershipChangeArgs
): Promise<MembershipReconciliation> {
  const { provider, change } = args;
  if (change.provider !== provider.provider) {
    throw new Error(
      `billing: ${provider.provider} reported a ${change.provider} change`
    );
  }
  const settle = () =>
    args.transact((tx) =>
      settleClosedCustomer(tx, {
        provider,
        customerId: change.customerId,
        nowMs: args.clock.now(),
      })
    );
  if (await settle()) return { kind: 'settled' };
  const owner = await ownerOf(args);
  if (owner === null) return { kind: 'unowned' };
  const applied = await applyCurrentMembership({
    transact: args.transact,
    clock: args.clock,
    accountId: owner.accountId,
    change,
    readAtMs: args.readAtMs,
    read: args.read,
  });
  if (!applied && (await settle())) return { kind: 'settled' };
  return { kind: 'projected', ...owner, applied };
}

export function reconciledAccounts(
  reconciliation: MembershipReconciliation
): readonly string[] {
  return reconciliation.kind === 'projected' &&
    (reconciliation.applied || reconciliation.linked)
    ? [reconciliation.accountId]
    : [];
}

export async function notifyReconciled(
  notifyUser: BillingNotify,
  reconciliation: MembershipReconciliation
): Promise<void> {
  if (reconciliation.kind !== 'projected') return;
  if (reconciliation.linked)
    await notifyUser(reconciliation.accountId, 'billing:customer', [
      'auth_external_accounts',
    ]);
  if (reconciliation.applied)
    await notifyUser(reconciliation.accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
}
