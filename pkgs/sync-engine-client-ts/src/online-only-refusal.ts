import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import {
  type MutationRegistrySource,
  resolveMutationRegistry,
} from './framework-options';
import { storeRejection } from './mutation-upload-queue';
import type { TableChangeBus } from './table-change-bus';

export const OFFLINE_REFUSAL = {
  code: 'OFFLINE',
  message: 'This action needs a connection.',
} as const;

export async function lastQueuedSeq(
  db: SqlClient,
  clientId: string
): Promise<number> {
  const rows = await db.query(sql<{ seq: number }>`
    SELECT COALESCE(MAX(seq), 0) AS seq FROM sync_engine_mutations
    WHERE client_id = ${clientId}
  `);
  return Number(rows[0]?.seq ?? 0);
}

export async function refuseQueuedOnlineOnly(args: {
  readonly db: SqlClient;
  readonly bus: TableChangeBus;
  readonly registry: MutationRegistrySource;
  readonly clientId: string;
  readonly now: () => number;
  readonly afterSeq: number;
}): Promise<void> {
  const queued = await args.db.query(sql<{ id: string; name: string }>`
    SELECT id, name FROM sync_engine_mutations
    WHERE client_id = ${args.clientId}
      AND deleted_at IS NULL
      AND seq > ${args.afterSeq}
  `);
  if (queued.length === 0) return;
  const registry = await resolveMutationRegistry(args.registry);
  const refused = queued.filter(
    (row) => registry[row.name]?.requiresOnline === true
  );
  if (refused.length === 0) return;
  const nowIso = new Date(args.now()).toISOString();
  await args.db.transaction(async (tx) => {
    for (const row of refused) {
      await storeRejection(
        tx,
        args.clientId,
        { status: 'rejected', mutationId: row.id, ...OFFLINE_REFUSAL },
        nowIso
      );
    }
    await runSqlChunks(
      refused.map((row) => row.id),
      200,
      async (chunk) => {
        await tx.run(sql`
          UPDATE sync_engine_mutations
          SET deleted_at = ${nowIso}, updated_at = ${nowIso}
          WHERE id IN (${join(chunk)})
            AND deleted_at IS NULL
        `);
      }
    );
  });
  args.bus.emit(['sync_engine_mutations', 'sync_engine_write_rejections']);
}

export function createOnlineOnlyRefusal(
  engine: {
    readonly db: SqlClient;
    readonly mutationRegistry: MutationRegistrySource;
    readonly getClientId: () => string;
    readonly now: () => number;
  },
  bus: TableChangeBus,
  onError: (error: unknown) => void
): { readonly troubleBegan: () => void; readonly lost: () => void } {
  let before: Promise<number> = Promise.resolve(0);
  return {
    troubleBegan: () => {
      before = lastQueuedSeq(engine.db, engine.getClientId()).catch(
        (error: unknown) => {
          onError(error);
          return Number.POSITIVE_INFINITY;
        }
      );
    },
    lost: () => {
      void before
        .then((afterSeq) =>
          refuseQueuedOnlineOnly({
            db: engine.db,
            bus,
            registry: engine.mutationRegistry,
            clientId: engine.getClientId(),
            now: engine.now,
            afterSeq,
          })
        )
        .catch(onError);
    },
  };
}
