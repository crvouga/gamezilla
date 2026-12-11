import type { Clock } from '@pkgs/clock-shared-ts/types';
import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import type { OutboxConsumerRegistry } from './define-consumer';

export type SyncOutboxSubscriptionsDeps = {
  readonly clock: Clock;
  readonly registry: OutboxConsumerRegistry;
};

export type SubscriptionSyncPlan = {
  readonly retired: readonly string[];
  readonly changed: readonly (readonly [string, string])[];
};

export function planSubscriptionSync(
  wanted: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>
): SubscriptionSyncPlan {
  return {
    retired: [...current.keys()].filter((id) => !wanted.has(id)),
    changed: [...wanted].filter(([id, type]) => current.get(id) !== type),
  };
}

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
  const { retired, changed } = planSubscriptionSync(wanted, current);
  if (retired.length === 0 && changed.length === 0) return;
  const nowIso = new Date(deps.clock.now()).toISOString();
  await retryConflictingTransaction(db, async (tx) => {
    if (retired.length > 0)
      await tx.run(
        sql`DELETE FROM outbox_subscriptions WHERE id IN (${join(retired)})`
      );
    await runSqlChunks(changed, 150, async (chunk) => {
      const values = chunk.map(([id, type]) => [
        id,
        type,
        nowIso,
        nowIso,
        null,
      ]);
      await tx.run(sql`
        INSERT INTO outbox_subscriptions (
          id, type, created_at, updated_at, deleted_at
        ) VALUES ${bulk(values)}
        ON CONFLICT (id) DO UPDATE
           SET type = excluded.type,
               updated_at = excluded.updated_at
      `);
    });
  });
}
