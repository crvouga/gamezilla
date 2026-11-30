import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export const PAYMENT_ACCESS_WITHIN_MS = 30_000;

const ACCESS_STATUSES = ['active', 'trialing'] as const;

export const paymentAccessDue = createMessageNamespace('billing', 'payment')(
  'access-due',
  (
    value
  ): value is {
    readonly accountId: string;
    readonly paidAtMs: number;
    readonly accessAtMs: number | null;
  } =>
    isPlainRecord(value) &&
    typeof value['accountId'] === 'string' &&
    typeof value['paidAtMs'] === 'number' &&
    (value['accessAtMs'] === null || typeof value['accessAtMs'] === 'number')
);

async function accessWrites(
  tx: SqlTx,
  accountId: string
): Promise<readonly number[]> {
  const rows = await tx.query(sql<{ updated_at: string }>`
    SELECT updated_at FROM billing_subscriptions
     WHERE account_id = ${accountId}
       AND deleted_at IS NULL
       AND status IN (${ACCESS_STATUSES[0]}, ${ACCESS_STATUSES[1]})
  `);
  return rows.map((row) => new Date(row.updated_at).getTime());
}

export async function schedulePaymentAccessCheck(
  tx: SqlTx,
  payment: {
    readonly provider: string;
    readonly customerId: string;
    readonly accountId: string;
    readonly paidAtMs: number;
    readonly nowMs: number;
  }
): Promise<void> {
  const id = `billing-payment-access:${payment.provider}:${payment.customerId}:${String(payment.paidAtMs)}`;
  const seen = (await accessWrites(tx, payment.accountId)).length > 0;
  await new Outbox({
    tx,
    env: { now: () => new Date(payment.nowMs), createId: () => id },
  }).send({
    id,
    message: paymentAccessDue({
      accountId: payment.accountId,
      paidAtMs: payment.paidAtMs,
      accessAtMs: seen ? payment.nowMs : null,
    }),
    availableAt: new Date(
      seen ? payment.nowMs : payment.paidAtMs + PAYMENT_ACCESS_WITHIN_MS
    ),
  });
}

export async function accessAfterPayment(
  tx: SqlTx,
  payment: {
    readonly accountId: string;
    readonly paidAtMs: number;
    readonly accessAtMs: number | null;
  }
): Promise<number | false> {
  if (payment.accessAtMs !== null)
    return Math.max(0, payment.accessAtMs - payment.paidAtMs);
  const writes = await accessWrites(tx, payment.accountId);
  if (writes.length === 0) return false;
  return Math.max(0, Math.min(...writes) - payment.paidAtMs);
}
