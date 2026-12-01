import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export async function settleDeletedAccountPayments(args: {
  tx: SqlTx;
  provider: MembershipBilling;
  customerId: string;
  accountId: string;
  confirmedAtMs: number;
  nowMs: number;
}): Promise<void> {
  const { tx, provider, customerId, accountId, confirmedAtMs, nowMs } = args;
  const payments = await provider.readPayments(customerId);
  for (const payment of payments) {
    if (
      payment.paidAtMs >= confirmedAtMs &&
      payment.refundedMinor < payment.amountMinor
    )
      await provider.refundPayment(payment.id);
  }
  const settled = await provider.readPayments(customerId);
  if (
    settled.some(
      (payment) =>
        payment.paidAtMs >= confirmedAtMs &&
        payment.refundedMinor < payment.amountMinor
    )
  )
    throw new Error('Payment return is still pending.');
  await recordPaymentEvidence(tx, accountId, provider.provider, {
    payments: settled,
    nowMs,
  });
}

export async function settleClosedCustomer(
  tx: SqlTx,
  args: {
    readonly provider: MembershipBilling;
    readonly customerId: string;
    readonly nowMs: number;
  }
): Promise<boolean> {
  const closures = await tx.query(
    sql<{
      account_id: string;
      confirmed_at: string;
    }>`SELECT account_id, confirmed_at FROM billing_account_closures WHERE provider = ${args.provider.provider} AND customer_id = ${args.customerId} LIMIT 1`
  );
  const closure = closures[0];
  if (closure === undefined) return false;
  await settleDeletedAccountPayments({
    tx,
    provider: args.provider,
    customerId: args.customerId,
    accountId: closure.account_id,
    confirmedAtMs: Date.parse(closure.confirmed_at),
    nowMs: args.nowMs,
  });
  return true;
}
