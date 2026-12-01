import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { schedulePaymentAccessCheck } from '@libs/billing-shared-ts/payment-access';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  CallbackResult,
  MembershipBilling,
  ReadCallbackInput,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Reconcile } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import statement from '@pkgs/sql-root-shared-ts/sql';
import { applyCurrentMembership } from './apply-membership-change';
import { countWebhookTimeliness } from './reconciliation-metrics';
import { settleDeletedAccountPayments } from './settle-deleted-payments';
import { webhookTimeliness } from './webhook-timeliness';

export type BillingCallbackHint = {
  readonly provider: MembershipBilling;
  readonly callback: ReadCallbackInput;
  readonly change: Extract<CallbackResult, { kind: 'membership' | 'payments' }>;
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

async function settleIfClosed(
  sql: SqlClient,
  deps: BillingRouteDeps,
  provider: MembershipBilling,
  customerId: string
): Promise<boolean> {
  const closures = await sql.query(
    statement<{
      account_id: string;
      confirmed_at: string;
    }>`SELECT account_id, confirmed_at FROM billing_account_closures WHERE provider = ${provider.provider} AND customer_id = ${customerId} LIMIT 1`
  );
  const closure = closures[0];
  if (closure === undefined) return false;
  await sql.transaction((tx) =>
    settleDeletedAccountPayments({
      tx,
      provider,
      customerId,
      accountId: closure.account_id,
      confirmedAtMs: Date.parse(closure.confirmed_at),
      nowMs: deps.clock.now(),
    })
  );
  return true;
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

export function reconcileBillingCallback(
  deps: BillingRouteDeps
): ReconcileBillingCallback {
  const log = deps.log.child({ route: 'billing:callback' });
  return async (hint) => {
    const { provider, callback, change } = hint;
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
    if (change.kind === 'payments')
      return await reconcilePayments(deps, sql, { ...hint, change }, accountId);
    const timeliness = await webhookTimeliness(sql, change);
    const applied = await applyCurrentMembership({
      sql,
      clock: deps.clock,
      accountId,
      change,
      read: async () => {
        const current = await provider.readCallback(callback);
        return current.kind === 'membership' ? current : null;
      },
    });
    countWebhookTimeliness(timeliness);
    if (applied)
      await deps.notifyUser(accountId, 'billing:membership', [
        'billing_subscriptions',
      ]);
    else await settleIfClosed(sql, deps, provider, change.customerId);
    return 'membership';
  };
}
