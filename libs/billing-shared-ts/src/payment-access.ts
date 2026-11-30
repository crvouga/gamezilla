/**
 * Whether a person who paid had what they paid for within thirty seconds,
 * measured from the provider's own time of payment. Each payment the
 * provider confirms is judged once, through one outbox event: when the
 * account already has access as the confirmation is handled, at that moment;
 * otherwise when the thirty seconds are up, from when the account's
 * membership last came to give access.
 */
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

/** The access-after-payment promise, in ms. */
export const PAYMENT_ACCESS_WITHIN_MS = 30_000;

/** Membership states that give the account what was paid for. */
const ACCESS_STATUSES = ['active', 'trialing'] as const;

export const paymentAccessDue = createMessageNamespace('billing', 'payment')(
  'access-due',
  (
    value
  ): value is {
    readonly accountId: string;
    readonly paidAtMs: number;
    /** When the account was seen with access, if it already had it. */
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

/**
 * One check per payment: the provider's repeated deliveries of the same
 * payment schedule nothing new.
 */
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

/**
 * How long after the payment the account had access: from the payment to
 * the last write of the membership that gives it (none before the payment),
 * or `false` when no membership gives access by the time of the check.
 */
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
