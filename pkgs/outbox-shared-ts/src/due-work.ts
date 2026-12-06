import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { unleased } from './delivery-claim';
import type { DrainOutboxDeps } from './drain';
import {
  expectedCountCase,
  matchingConsumerPredicate,
  reconciledEvents,
} from './ensure-deliveries';

export async function hasDueOutboxWork(
  args: Pick<
    DrainOutboxDeps,
    | 'db'
    | 'clock'
    | 'registry'
    | 'eventIds'
    | 'causationIds'
    | 'reconcileSinceMs'
  >
): Promise<boolean> {
  const consumers = args.registry.all();
  const types = args.registry.messageTypes();
  if (
    consumers.length === 0 ||
    types.length === 0 ||
    args.eventIds?.length === 0 ||
    args.causationIds?.length === 0
  )
    return false;
  const nowIso = new Date(args.clock.now()).toISOString();
  const rows = await args.db.query(sql<{ due_work: number }>`
    SELECT 1 AS due_work FROM outbox_deliveries d
    WHERE d.processed_at IS NULL AND d.deleted_at IS NULL
      AND d.available_at <= ${nowIso}
      AND ${unleased(nowIso)}
      AND d.consumer_id IN (${join(consumers.map((consumer) => consumer.id))})
      ${args.eventIds === undefined ? sql`` : sql`AND d.event_id IN (${join(args.eventIds)})`}
      ${args.causationIds === undefined ? sql`` : sql`AND d.event_id IN (SELECT id FROM outbox_events WHERE causation_id IN (${join(args.causationIds)}))`}
    UNION ALL
    SELECT 1 AS due_work FROM outbox_events e
    WHERE e.deleted_at IS NULL
      AND e.type IN (${join(types)})
      AND (e.available_at IS NULL OR e.available_at <= ${nowIso})
      ${reconciledEvents(args)}
      AND (
        SELECT COUNT(*)
          FROM outbox_deliveries d
         WHERE d.event_id = e.id
           AND d.deleted_at IS NULL
           AND (${matchingConsumerPredicate(args.registry, types)})
      ) < ${expectedCountCase(args.registry, types)}
    LIMIT 1
  `);
  return rows.length > 0;
}
