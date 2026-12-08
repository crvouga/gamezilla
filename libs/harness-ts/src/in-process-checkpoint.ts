import type { ActorCheckpointPort } from './client-checkpoint';
import {
  dumpProductHarnessClientDurable,
  restoreProductHarnessClientDurable,
} from './client-durable';
import type { Harness } from './create-harness';
import { migrateCompositionClientSqlite } from './migrate-composition';

export function inProcessCheckpoint(
  harness: Harness,
  actorId: string
): ActorCheckpointPort {
  return {
    capture: async () => {
      const handle = harness.clientSql(actorId);
      const sql =
        handle === undefined ? new Uint8Array() : await handle.exportBytes();
      const kv = dumpProductHarnessClientDurable(
        harness.clientNamespace(actorId)
      );
      return { sql, kv };
    },
    restore: async (checkpoint) => {
      restoreProductHarnessClientDurable(harness.clientNamespace(actorId), {
        ...checkpoint.kv,
      });
      let handle = harness.clientSql(actorId);
      if (handle === undefined) {
        await (await harness.client(actorId)).openSqlClient();
        handle = harness.clientSql(actorId);
      }
      if (handle !== undefined && checkpoint.sql.byteLength > 0) {
        await handle.importBytes(checkpoint.sql);
        await migrateCompositionClientSqlite(harness.composition.app, {
          sqlClient: handle.sqlClient,
          now: () => harness.clock.now(),
        });
      }
    },
  };
}
