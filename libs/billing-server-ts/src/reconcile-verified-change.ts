import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { schedulePaymentAccessCheck } from '@libs/billing-shared-ts/payment-access';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  CallbackResult,
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { transactWith } from './apply-membership-change';
import {
  notifyReconciled,
  reconcileMembershipChange,
} from './reconcile-membership-change';
import { countWebhookTimeliness } from './reconciliation-metrics';
import { settleClosedCustomer } from './settle-deleted-payments';
import { webhookTimeliness } from './webhook-timeliness';

export type VerifiedReconciliation =
  | 'settled'
  | 'unlinked'
  | 'payments'
  | 'membership';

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
  hint: {
    readonly provider: MembershipBilling;
    readonly change: Extract<CallbackResult, { kind: 'payments' }>;
  },
  accountId: string
): Promise<VerifiedReconciliation> {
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

export type VerifiedChange = {
  readonly provider: MembershipBilling;
  readonly change: Extract<CallbackResult, { kind: 'membership' | 'payments' }>;
  readonly readAtMs: number;
  readonly readMembership: () => Promise<MembershipChange | null>;
};

async function reconcileMembershipCallback(
  deps: BillingRouteDeps,
  log: Logger,
  verified: VerifiedChange & {
    readonly change: Extract<CallbackResult, { kind: 'membership' }>;
  }
): Promise<VerifiedReconciliation> {
  const { provider, change, readAtMs, readMembership } = verified;
  const sql = deps.getSqlClient();
  const timeliness = await webhookTimeliness(sql, change);
  const reconciliation = await reconcileMembershipChange({
    transact: transactWith(sql),
    clock: deps.clock,
    createId: deps.createId,
    provider,
    change,
    readAtMs,
    read: readMembership,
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

export async function reconcileVerifiedChange(
  deps: BillingRouteDeps,
  log: Logger,
  verified: VerifiedChange
): Promise<VerifiedReconciliation> {
  const { provider, change } = verified;
  if (change.kind === 'membership')
    return await reconcileMembershipCallback(deps, log, {
      ...verified,
      change,
    });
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
  return await reconcilePayments(deps, sql, { provider, change }, accountId);
}
