import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

export type ClaimRow = {
  readonly id: string;
  readonly event_id: string;
  readonly consumer_id: string;
  readonly attempts: number;
  readonly available_at: string;
  readonly claimed_until: string;
};

export const OUTBOX_DELIVERY_LEASE_MS = 5 * 60_000;

export type ClaimScope = {
  readonly clock: Clock;
  readonly limit: number;
  readonly consumerIds: readonly string[];
  readonly eventIds?: readonly string[];
  readonly causationIds?: readonly string[];
};

export const unleased = (nowIso: string) =>
  sql`(claimed_until IS NULL OR claimed_until <= ${nowIso})`;

export async function leaseDueDeliveries(
  tx: SqlTx,
  scope: ClaimScope
): Promise<readonly ClaimRow[]> {
  const { clock, limit, consumerIds, eventIds, causationIds } = scope;
  if (consumerIds.length === 0 || eventIds?.length === 0) return [];
  const now = clock.now();
  const nowIso = new Date(now).toISOString();
  const claimedUntil = new Date(now + OUTBOX_DELIVERY_LEASE_MS).toISOString();
  const rows = await tx.query(sql<Omit<ClaimRow, 'claimed_until'>>`
    UPDATE outbox_deliveries
       SET claimed_until = ${claimedUntil}
     WHERE ${unleased(nowIso)}
       AND id IN (
         SELECT id
           FROM outbox_deliveries
          WHERE processed_at IS NULL
            AND deleted_at IS NULL
            AND available_at <= ${nowIso}
            AND ${unleased(nowIso)}
            AND consumer_id IN (${join(consumerIds)})
            ${eventIds === undefined ? sql`` : sql`AND event_id IN (${join(eventIds)})`}
            ${causationIds === undefined ? sql`` : sql`AND event_id IN (SELECT id FROM outbox_events WHERE causation_id IN (${join(causationIds)}))`}
          ORDER BY available_at ASC, id ASC
          LIMIT ${limit}
       )
    RETURNING id, event_id, consumer_id, attempts, available_at
  `);
  return rows
    .map((row) => ({ ...row, claimed_until: claimedUntil }))
    .sort(
      (a, b) =>
        new Date(a.available_at).getTime() -
          new Date(b.available_at).getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
}

export async function releaseLeases(
  db: SqlClient,
  claims: readonly ClaimRow[]
): Promise<void> {
  if (claims.length === 0) return;
  await db.run(sql`
    UPDATE outbox_deliveries
       SET claimed_until = ${null}
     WHERE id IN (${join(claims.map((claim) => claim.id))})
       AND claimed_until = ${present(claims[0], 'claims[0]').claimed_until}
       AND processed_at IS NULL
  `);
}

export async function lockDeliveryClaim(
  tx: SqlTx,
  claim: ClaimRow,
  nowIso: string
): Promise<boolean> {
  const locked = await tx.run(sql`
    UPDATE outbox_deliveries SET updated_at = updated_at
    WHERE event_id = ${claim.event_id} AND consumer_id = ${claim.consumer_id}
      AND attempts = ${claim.attempts} AND processed_at IS NULL
      AND deleted_at IS NULL
      AND claimed_until = ${claim.claimed_until}
      AND available_at <= ${nowIso}
  `);
  return locked.changes > 0;
}

export async function markDeliveryProcessed(
  tx: SqlTx,
  claim: ClaimRow,
  clock: Clock
): Promise<void> {
  const nowIso = new Date(clock.now()).toISOString();
  await tx.run(sql`
    UPDATE outbox_deliveries
       SET processed_at = ${nowIso},
           claimed_until = ${null},
           last_error = ${null}
     WHERE event_id = ${claim.event_id}
       AND consumer_id = ${claim.consumer_id}
  `);
}
