import type { MembershipPayment } from '@pkgs/billing-root-shared-ts/membership';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import {
  querySqlChunks,
  runSqlChunks,
} from '@pkgs/sql-root-shared-ts/sql-batches';
import { recordPaymentTelemetry } from './telemetry';

type PreparedPayment = {
  readonly id: string;
  readonly payment: MembershipPayment;
  readonly eraseBy: string;
};

async function updateRetainedExpiredPayments(
  tx: SqlTx,
  provider: string,
  nowMs: number,
  expired: readonly PreparedPayment[]
): Promise<void> {
  if (expired.length === 0) return;
  const now = new Date(nowMs).toISOString();
  const retainedRows = await querySqlChunks(expired, 100, (chunk) =>
    tx.query(sql<{ id: string }>`
      SELECT id FROM billing_payment_evidence
      WHERE id IN (${join(chunk.map((item) => item.id))})
        AND deleted_at IS NULL AND legal_purpose IS NOT NULL
    `)
  );
  const retainedIds = new Set(retainedRows.map((row) => row.id));
  const retained = expired.filter((item) => retainedIds.has(item.id));
  await runSqlChunks(retained, 100, async (chunk) => {
    const cases = chunk.map(
      (item) => sql`WHEN ${item.id} THEN ${item.payment.refundedMinor}`
    );
    await tx.run(sql`
      UPDATE billing_payment_evidence
      SET refunded_minor = CASE id ${join(cases, ' ')} ELSE refunded_minor END,
          updated_at = ${now}
      WHERE id IN (${join(chunk.map((item) => item.id))})
        AND deleted_at IS NULL AND legal_purpose IS NOT NULL
    `);
  });
  for (const item of retained) {
    await recordPaymentTelemetry(tx, provider, item.payment, nowMs);
  }
}

async function upsertActivePayments(
  tx: SqlTx,
  accountId: string,
  provider: string,
  input: { readonly nowMs: number; readonly active: readonly PreparedPayment[] }
): Promise<void> {
  const { nowMs, active } = input;
  if (active.length === 0) return;
  const now = new Date(nowMs).toISOString();
  const recordedRows = await querySqlChunks(active, 50, (chunk) => {
    const rows = chunk.map((item) => [
      item.id,
      now,
      now,
      accountId,
      provider,
      item.payment.id,
      new Date(item.payment.paidAtMs).toISOString(),
      item.payment.amountMinor,
      item.payment.currency,
      item.payment.refundedMinor,
      item.eraseBy,
    ]);
    return tx.query(sql<{ id: string }>`
      INSERT INTO billing_payment_evidence (id, created_at, updated_at, account_id, provider, payment_id, paid_at, amount_minor, currency, refunded_minor, erase_by)
      VALUES ${bulk(rows)}
      ON CONFLICT (id) DO UPDATE SET refunded_minor = excluded.refunded_minor, updated_at = excluded.updated_at
      WHERE billing_payment_evidence.deleted_at IS NULL
      RETURNING id
    `);
  });
  const recordedIds = new Set(recordedRows.map((row) => row.id));
  for (const item of active) {
    if (!recordedIds.has(item.id)) continue;
    const eventId = `billing-payment-retention:${provider}:${item.payment.id}`;
    await new Outbox({
      tx,
      env: { now: () => new Date(nowMs), createId: () => eventId },
    }).send({
      id: eventId,
      message: paymentRetentionEnded({ paymentId: item.payment.id }),
      availableAt: new Date(item.eraseBy),
    });
    await recordPaymentTelemetry(tx, provider, item.payment, nowMs);
  }
}

export const paymentRetentionEnded = createMessageNamespace(
  'billing',
  'privacy'
)(
  'retention-ended',
  (value): value is { readonly paymentId: string } =>
    isPlainRecord(value) && typeof value['paymentId'] === 'string'
);

export function paymentEraseBy(paidAtMs: number): string {
  const end = new Date(paidAtMs);
  end.setUTCFullYear(end.getUTCFullYear() + 7);
  return end.toISOString();
}

export async function recordPaymentEvidence(
  tx: SqlTx,
  accountId: string,
  provider: string,
  input: { payments: readonly MembershipPayment[]; nowMs: number }
): Promise<void> {
  const { payments, nowMs } = input;
  const byId = new Map<string, PreparedPayment>();
  for (const payment of payments) {
    const id = `${provider}:${payment.id}`;
    byId.set(id, { id, payment, eraseBy: paymentEraseBy(payment.paidAtMs) });
  }
  const expired: PreparedPayment[] = [];
  const active: PreparedPayment[] = [];
  for (const item of byId.values()) {
    if (Date.parse(item.eraseBy) <= nowMs) expired.push(item);
    else active.push(item);
  }
  await updateRetainedExpiredPayments(tx, provider, nowMs, expired);
  await upsertActivePayments(tx, accountId, provider, { nowMs, active });
}

export async function eraseExpiredPaymentEvidence(
  tx: SqlTx,
  nowMs: number
): Promise<void> {
  const now = new Date(nowMs).toISOString();
  await tx.run(
    sql`UPDATE billing_payment_evidence SET deleted_at = ${now}, account_id = ${null}, payment_id = ${null}, paid_at = ${null}, amount_minor = ${null}, currency = ${null}, refunded_minor = ${null}, updated_at = ${now} WHERE erase_by <= ${now} AND legal_purpose IS NULL AND deleted_at IS NULL`
  );
}
