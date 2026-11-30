import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import type { DrainOutboxDeps } from './drain';

/**
 * How far back an unscoped drain looks for events still missing a delivery.
 * Event writers create deliveries themselves, so only events written before
 * their consumer was subscribed (the minutes after a release adds one) need
 * this. A clock window rather than a stored cursor: transactions commit out
 * of created_at order, so a cursor can pass an event that commits late and
 * miss it for good, and advancing it would write a row every round. An hour
 * outlasts any transaction and many missed schedules, and the created_at index
 * keeps the read to that hour instead of the whole history.
 */
export const OUTBOX_RECONCILIATION_WINDOW_MS = 60 * 60_000;

/** Events given a delivery per consumer in one pass. */
const DELIVERIES_PER_CONSUMER_PER_PASS = 200;

export type DeliveryCandidate = {
  readonly event_id: string;
  readonly consumer_id: string;
  readonly available_at: string;
};

type ReconcileScope = Pick<
  DrainOutboxDeps,
  'clock' | 'registry' | 'eventIds' | 'causationIds'
>;

/** The reconciled events: a drain's own scope, or else the recent window. */
export function reconciledEvents(scope: ReconcileScope) {
  const scoped = [
    scope.eventIds !== undefined && scope.eventIds.length > 0
      ? sql`AND e.id IN (${join(scope.eventIds)})`
      : sql``,
    scope.causationIds === undefined
      ? sql``
      : sql`AND e.causation_id IN (${join(scope.causationIds)})`,
  ];
  if (scope.eventIds !== undefined || scope.causationIds !== undefined)
    return join(scoped, ' ');
  const since = new Date(
    scope.clock.now() - OUTBOX_RECONCILIATION_WINDOW_MS
  ).toISOString();
  return sql`AND e.created_at >= ${since}`;
}

/**
 * Events in scope still missing a delivery. Callers read this outside the
 * transaction that inserts them, so no writing transaction holds a range read
 * over outbox_events that every concurrent event append would conflict with.
 */
export async function findMissingDeliveries(
  db: SqlTx,
  deps: ReconcileScope
): Promise<readonly DeliveryCandidate[]> {
  const consumers = deps.registry.all();
  if (consumers.length === 0) return [];
  const nowIso = new Date(deps.clock.now()).toISOString();
  const subscriptions = join(
    consumers.map(
      (consumer) =>
        sql`SELECT ${consumer.on.type} AS type, ${consumer.id} AS consumer_id`
    ),
    ' UNION ALL '
  );
  return db.query(sql<DeliveryCandidate>`
    SELECT e.id AS event_id, s.consumer_id,
           COALESCE(e.available_at, ${nowIso}) AS available_at
      FROM outbox_events e
      JOIN (${subscriptions}) s ON s.type = e.type
     WHERE e.deleted_at IS NULL
       ${reconciledEvents(deps)}
       AND NOT EXISTS (
         SELECT 1
           FROM outbox_deliveries d
          WHERE d.event_id = e.id
            AND d.consumer_id = s.consumer_id
            AND d.deleted_at IS NULL
       )
     LIMIT ${DELIVERIES_PER_CONSUMER_PER_PASS * consumers.length}
  `);
}

/** Insert within the portable binding budget; a delivery made meanwhile wins. */
export async function insertDeliveries(
  tx: SqlTx,
  deps: Pick<DrainOutboxDeps, 'clock' | 'createId'>,
  candidates: readonly DeliveryCandidate[]
): Promise<void> {
  const nowIso = new Date(deps.clock.now()).toISOString();
  // Independent IDs prevent delimiter collisions and competing materializers
  // from conflicting on the primary key instead of the logical pair.
  // Ten bindings per row, within the lowest supported SQLite variable limit.
  for (let offset = 0; offset < candidates.length; offset += 99) {
    const values = candidates
      .slice(offset, offset + 99)
      .map((row) => [
        deps.createId(),
        row.event_id,
        row.consumer_id,
        0,
        row.available_at,
        null,
        null,
        nowIso,
        nowIso,
        null,
      ]);
    await tx.run(sql`
      INSERT INTO outbox_deliveries (
        id, event_id, consumer_id, attempts, available_at, processed_at,
        last_error, created_at, updated_at, deleted_at
      ) VALUES ${bulk(values)}
      ON CONFLICT (event_id, consumer_id) DO NOTHING
    `);
  }
}

/** Create the missing deliveries in scope through one handle. */
export async function ensureDeliveries(
  tx: SqlTx,
  deps: DrainOutboxDeps
): Promise<void> {
  await insertDeliveries(tx, deps, await findMissingDeliveries(tx, deps));
}
