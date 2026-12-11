import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { type ClaimRow, leaseDueDeliveries } from './delivery-claim';
import type { DrainOutboxDeps, ObserveOutboxPhase } from './drain';

export const OUTBOX_RECONCILIATION_WINDOW_MS = 60 * 60_000;

const DELIVERIES_PER_CONSUMER_PER_PASS = 200;

export type DeliveryCandidate = {
  readonly event_id: string;
  readonly consumer_id: string;
  readonly available_at: string;
};

type ReconcileScope = Pick<
  DrainOutboxDeps,
  'clock' | 'registry' | 'eventIds' | 'causationIds' | 'reconcileSinceMs'
>;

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
    scope.reconcileSinceMs ??
      scope.clock.now() - OUTBOX_RECONCILIATION_WINDOW_MS
  ).toISOString();
  return sql`AND e.created_at >= ${since}`;
}

type RawDeliveryRow = {
  readonly event_id: string;
  readonly type: string;
  readonly available_at: string;
  readonly existing_consumer_id: string | null;
};

export function groupMissingFromRows(
  rows: readonly RawDeliveryRow[],
  registry: DrainOutboxDeps['registry'],
  limit: number
): DeliveryCandidate[] {
  const byEvent = new Map<
    string,
    {
      readonly type: string;
      readonly availableAt: string;
      readonly existing: Set<string>;
    }
  >();
  for (const row of rows) {
    let entry = byEvent.get(row.event_id);
    if (entry === undefined) {
      entry = {
        type: row.type,
        availableAt: row.available_at,
        existing: new Set<string>(),
      };
      byEvent.set(row.event_id, entry);
    }
    if (row.existing_consumer_id !== null) {
      entry.existing.add(row.existing_consumer_id);
    }
  }
  const missing: DeliveryCandidate[] = [];
  for (const [eventId, entry] of byEvent) {
    for (const consumer of registry.consumersForType(entry.type)) {
      if (entry.existing.has(consumer.id)) continue;
      missing.push({
        event_id: eventId,
        consumer_id: consumer.id,
        available_at: entry.availableAt,
      });
      if (missing.length >= limit) return missing;
    }
  }
  return missing;
}

export function matchingConsumerPredicate(
  registry: DrainOutboxDeps['registry'],
  types: readonly string[]
) {
  return join(
    types.map(
      (type) =>
        sql`(e.type = ${type} AND d.consumer_id IN (${join(
          registry.consumersForType(type).map((consumer) => consumer.id)
        )}))`
    ),
    ' OR '
  );
}

export function expectedCountCase(
  registry: DrainOutboxDeps['registry'],
  types: readonly string[]
) {
  return sql`CASE e.type ${join(
    types.map(
      (type) => sql`WHEN ${type} THEN ${registry.consumersForType(type).length}`
    ),
    ' '
  )} ELSE 0 END`;
}

export async function findMissingDeliveries(
  db: SqlTx,
  deps: ReconcileScope,
  limit = DELIVERIES_PER_CONSUMER_PER_PASS * deps.registry.all().length
): Promise<readonly DeliveryCandidate[]> {
  const types = deps.registry.messageTypes();
  if (types.length === 0 || limit <= 0) return [];
  const nowIso = new Date(deps.clock.now()).toISOString();
  const rows = await db.query(sql<RawDeliveryRow>`
    SELECT e.id AS event_id, e.type,
           COALESCE(e.available_at, ${nowIso}) AS available_at,
           d.consumer_id AS existing_consumer_id
      FROM (
        SELECT e.id, e.type, e.available_at
          FROM outbox_events e
         WHERE e.deleted_at IS NULL
           AND e.type IN (${join(types)})
           ${reconciledEvents(deps)}
           AND (
             SELECT COUNT(*)
               FROM outbox_deliveries d
              WHERE d.event_id = e.id
                AND d.deleted_at IS NULL
                AND (${matchingConsumerPredicate(deps.registry, types)})
           ) < ${expectedCountCase(deps.registry, types)}
         LIMIT ${limit}
      ) e
      LEFT JOIN outbox_deliveries d
        ON d.event_id = e.id
       AND d.deleted_at IS NULL
  `);
  return groupMissingFromRows(rows, deps.registry, limit);
}

export async function hasMissingDeliveries(
  db: SqlTx,
  deps: ReconcileScope
): Promise<boolean> {
  return (await findMissingDeliveries(db, deps, 1)).length > 0;
}

export async function insertDeliveries(
  tx: SqlTx,
  deps: Pick<DrainOutboxDeps, 'clock' | 'createId'>,
  candidates: readonly DeliveryCandidate[]
): Promise<void> {
  const nowIso = new Date(deps.clock.now()).toISOString();
  await runSqlChunks(candidates, 99, async (chunk) => {
    const values = chunk.map((row) => [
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
  });
}

export async function ensureDeliveries(
  tx: SqlTx,
  deps: DrainOutboxDeps
): Promise<void> {
  await insertDeliveries(tx, deps, await findMissingDeliveries(tx, deps));
}

export async function materializeClaims(
  deps: DrainOutboxDeps,
  observe: ObserveOutboxPhase,
  limit: number
): Promise<readonly ClaimRow[]> {
  const missing = await observe('outbox-materialize', () =>
    findMissingDeliveries(deps.db, deps)
  );
  const claimScope = {
    clock: deps.clock,
    limit,
    consumerIds: deps.registry.all().map((consumer) => consumer.id),
    ...(deps.eventIds === undefined ? {} : { eventIds: deps.eventIds }),
    ...(deps.causationIds === undefined
      ? {}
      : { causationIds: deps.causationIds }),
  };
  if (missing.length === 0) {
    return observe('outbox-claim', () =>
      leaseDueDeliveries(deps.db, claimScope)
    );
  }
  return retryConflictingTransaction(deps.db, async (tx) => {
    await insertDeliveries(tx, deps, missing);
    return observe('outbox-claim', () => leaseDueDeliveries(tx, claimScope));
  });
}
