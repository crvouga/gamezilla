import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import type { DrainOutboxDeps } from './drain';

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

export async function findMissingDeliveries(
  db: SqlTx,
  deps: ReconcileScope,
  limit = DELIVERIES_PER_CONSUMER_PER_PASS * deps.registry.all().length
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
     LIMIT ${limit}
  `);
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

export async function ensureDeliveries(
  tx: SqlTx,
  deps: DrainOutboxDeps
): Promise<void> {
  await insertDeliveries(tx, deps, await findMissingDeliveries(tx, deps));
}
