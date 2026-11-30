import type { Clock } from '@pkgs/clock-shared-ts/types';
import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import type { OutboxConsumerRegistry } from './define-consumer';

export type SyncOutboxSubscriptionsDeps = {
  readonly clock: Clock;
  /** Every consumer the server runs: a consumer missing from it is retired. */
  readonly registry: OutboxConsumerRegistry;
};

/**
 * Record which consumers the deployed server runs, so each event writer
 * creates the event's deliveries in its own transaction. The scheduled round
 * calls this with the whole registry. An unchanged set is only read, so the
 * writers reading it never conflict with it.
 *
 * A newly subscribed consumer gets deliveries for events written from then on,
 * plus those the scheduled round's reconciliation window still covers. Older
 * events are never delivered to it.
 */
export async function syncOutboxSubscriptions(
  db: SqlClient,
  deps: SyncOutboxSubscriptionsDeps
): Promise<void> {
  const wanted = new Map(
    deps.registry.all().map((consumer) => [consumer.id, consumer.on.type])
  );
  const current = new Map(
    (
      await db.query(
        sql<{
          id: string;
          type: string;
        }>`SELECT id, type FROM outbox_subscriptions`
      )
    ).map((row) => [row.id, row.type])
  );
  const retired = [...current.keys()].filter((id) => !wanted.has(id));
  const changed = [...wanted].filter(([id, type]) => current.get(id) !== type);
  if (retired.length === 0 && changed.length === 0) return;
  const nowIso = new Date(deps.clock.now()).toISOString();
  await retryConflictingTransaction(db, async (tx) => {
    if (retired.length > 0)
      await tx.run(
        sql`DELETE FROM outbox_subscriptions WHERE id IN (${join(retired)})`
      );
    // Five bindings per row, within the lowest supported SQLite variable limit.
    for (let offset = 0; offset < changed.length; offset += 150) {
      const values = changed
        .slice(offset, offset + 150)
        .map(([id, type]) => [id, type, nowIso, nowIso, null]);
      await tx.run(sql`
        INSERT INTO outbox_subscriptions (
          id, type, created_at, updated_at, deleted_at
        ) VALUES ${bulk(values)}
        ON CONFLICT (id) DO UPDATE
           SET type = excluded.type,
               updated_at = excluded.updated_at
      `);
    }
  });
}
