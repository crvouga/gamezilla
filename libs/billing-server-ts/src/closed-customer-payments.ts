import type {
  MembershipBilling,
  MembershipPayment,
} from '@pkgs/billing-root-shared-ts/membership';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { isTransientConflict } from '@pkgs/sql-client-root-shared-ts/transient-conflict';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { settleDeletedAccountPayments } from './settle-deleted-payments';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

export const CLOSED_CUSTOMER_PAYMENT_WATCH_MS = 400 * DAY_MS;

export const CLOSED_CUSTOMER_PAYMENT_RECHECK_MS = 6 * HOUR_MS;

export type ClosedCustomerSweep = {
  readonly checked: number;
  readonly refunded: number;
  readonly failed: number;
};

type ClosureRow = {
  readonly id: string;
  readonly account_id: string;
  readonly customer_id: string;
  readonly confirmed_at: string | Date;
};

function isUnsettledSince(
  confirmedAtMs: number
): (payment: MembershipPayment) => boolean {
  return (payment) =>
    payment.paidAtMs >= confirmedAtMs &&
    payment.refundedMinor < payment.amountMinor;
}

async function dueClosures(
  tx: SqlTx,
  args: {
    readonly provider: string;
    readonly nowMs: number;
    readonly limit: number;
  }
): Promise<readonly ClosureRow[]> {
  const watchedSince = new Date(
    args.nowMs - CLOSED_CUSTOMER_PAYMENT_WATCH_MS
  ).toISOString();
  const recheckBefore = new Date(
    args.nowMs - CLOSED_CUSTOMER_PAYMENT_RECHECK_MS
  ).toISOString();
  return await tx.query(sql<ClosureRow>`
    SELECT id, account_id, customer_id, confirmed_at
      FROM billing_account_closures
     WHERE provider = ${args.provider}
       AND customer_id IS NOT NULL
       AND account_id IS NOT NULL
       AND deleted_at IS NULL
       AND confirmed_at >= ${watchedSince}
       AND (payments_checked_at IS NULL OR payments_checked_at <= ${recheckBefore})
     ORDER BY COALESCE(payments_checked_at, confirmed_at), id
     LIMIT ${args.limit}
  `);
}

async function claimClosure(
  tx: SqlTx,
  args: { readonly id: string; readonly nowMs: number }
): Promise<boolean> {
  const recheckBefore = new Date(
    args.nowMs - CLOSED_CUSTOMER_PAYMENT_RECHECK_MS
  ).toISOString();
  const claimed = await tx.run(sql`
    UPDATE billing_account_closures
       SET payments_checked_at = ${new Date(args.nowMs).toISOString()}
     WHERE id = ${args.id}
       AND (payments_checked_at IS NULL OR payments_checked_at <= ${recheckBefore})
  `);
  return claimed.changes > 0;
}

async function settleClosure(
  tx: SqlTx,
  args: {
    readonly provider: MembershipBilling;
    readonly closure: ClosureRow;
    readonly nowMs: number;
  }
): Promise<boolean> {
  const { provider, closure, nowMs } = args;
  const confirmedAtMs = new Date(closure.confirmed_at).getTime();
  const payments = await provider.readPayments(closure.customer_id);
  if (!payments.some(isUnsettledSince(confirmedAtMs))) return false;
  await settleDeletedAccountPayments({
    tx,
    provider,
    customerId: closure.customer_id,
    accountId: closure.account_id,
    confirmedAtMs,
    nowMs,
  });
  return true;
}

export async function settleClosedCustomerPayments(
  tx: SqlTx,
  args: {
    readonly provider: MembershipBilling;
    readonly nowMs: number;
    readonly limit: number;
  }
): Promise<ClosedCustomerSweep> {
  const { provider, nowMs } = args;
  const closures = await dueClosures(tx, {
    provider: provider.provider,
    nowMs,
    limit: args.limit,
  });
  const sweep = { checked: 0, refunded: 0, failed: 0 };
  for (const closure of closures) {
    if (!(await claimClosure(tx, { id: closure.id, nowMs }))) continue;
    sweep.checked += 1;
    try {
      if (await settleClosure(tx, { provider, closure, nowMs }))
        sweep.refunded += 1;
    } catch (error) {
      if (isTransientConflict(error)) throw error;
      sweep.failed += 1;
    }
  }
  return sweep;
}
