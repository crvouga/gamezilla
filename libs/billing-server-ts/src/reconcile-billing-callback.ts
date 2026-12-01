import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { schedulePaymentAccessCheck } from '@libs/billing-shared-ts/payment-access';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  CallbackResult,
  MembershipBilling,
  ReadCallbackInput,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { Reconcile } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { transactWith } from './apply-membership-change';
import {
  notifyReconciled,
  reconcileMembershipChange,
} from './reconcile-membership-change';
import { countWebhookTimeliness } from './reconciliation-metrics';
import { settleClosedCustomer } from './settle-deleted-payments';
import { webhookTimeliness } from './webhook-timeliness';

export type BillingCallbackHint = {
  readonly provider: MembershipBilling;
  readonly callback: ReadCallbackInput;
  readonly change: Extract<CallbackResult, { kind: 'membership' | 'payments' }>;
  readonly readAtMs: number;
};

export type BillingCallbackReconciliation =
  | 'settled'
  | 'unlinked'
  | 'payments'
  | 'membership';

export type ReconcileBillingCallback = Reconcile<
  BillingCallbackHint,
  BillingCallbackReconciliation
>;

function settleIfClosed(
  sql: SqlClient,
  deps: BillingRouteDeps,
  provider: MembershipBilling,
  customerId: string
): Promise<boolean> {
  return sql.transaction((tx) =>
    settleClosedCustomer(tx, {
      provider,
      customerId,
      nowMs: deps.clock.now(),
    })
  );
}

async function reconcilePayments(
  deps: BillingRouteDeps,
  sql: SqlClient,
  hint: BillingCallbackHint & {
    readonly change: Extract<CallbackResult, { kind: 'payments' }>;
  },
  accountId: string
): Promise<BillingCallbackReconciliation> {
  const { provider, change } = hint;
  const payments = await provider.readPayments(change.customerId);
  if (await settleIfClosed(sql, deps, provider, change.customerId))
    return 'settled';
  await sql.transaction(async (tx) => {
    const nowMs = deps.clock.now();
    await recordPaymentEvidence(tx, accountId, provider.provider, {
      payments,
      nowMs,
    });
    await schedulePaymentAccessCheck(tx, {
      provider: provider.provider,
      customerId: change.customerId,
      accountId,
      paidAtMs: change.paidAtMs,
      nowMs,
    });
  });
  return 'payments';
}

async function reconcileMembershipCallback(
  deps: BillingRouteDeps,
  log: Logger,
  hint: BillingCallbackHint & {
    readonly change: Extract<CallbackResult, { kind: 'membership' }>;
  }
): Promise<BillingCallbackReconciliation> {
  const { provider, callback, change, readAtMs } = hint;
  const sql = deps.getSqlClient();
  const timeliness = await webhookTimeliness(sql, change);
  const reconciliation = await reconcileMembershipChange({
    transact: transactWith(sql),
    clock: deps.clock,
    createId: deps.createId,
    provider,
    change,
    readAtMs,
    read: async () => {
      const current = await provider.readCallback(callback);
      return current.kind === 'membership' ? current : null;
    },
    accountHint: null,
  });
  if (reconciliation.kind === 'settled') return 'settled';
  if (reconciliation.kind === 'unowned') {
    log.warn('billing callback: no account is linked to the customer', {
      provider: provider.provider,
      kind: change.kind,
    });
    return 'unlinked';
  }
  countWebhookTimeliness(timeliness);
  await notifyReconciled(deps.notifyUser, reconciliation);
  return 'membership';
}

export function reconcileBillingCallback(
  deps: BillingRouteDeps
): ReconcileBillingCallback {
  const log = deps.log.child({ route: 'billing:callback' });
  return async (hint) => {
    const { provider, change } = hint;
    if (change.kind === 'membership')
      return await reconcileMembershipCallback(deps, log, { ...hint, change });
    const sql = deps.getSqlClient();
    const accountId = await new CustomerLinks(sql).accountOf(
      change.provider,
      change.customerId
    );
    if (await settleIfClosed(sql, deps, provider, change.customerId))
      return 'settled';
    if (accountId === null) {
      log.warn('billing callback: no account is linked to the customer', {
        provider: provider.provider,
        kind: change.kind,
      });
      return 'unlinked';
    }
    return await reconcilePayments(deps, sql, { ...hint, change }, accountId);
  };
}
