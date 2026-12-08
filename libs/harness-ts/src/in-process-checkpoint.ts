import type { ActorCheckpointPort } from './client-checkpoint';
import {
  dumpProductHarnessClientStorage,
  restoreProductHarnessClientDurable,
  restoreProductHarnessClientStorage,
} from './client-durable';
import type { Harness } from './create-harness';
import { isStringRecord } from './json-shapes';
import { migrateCompositionClientSqlite } from './migrate-composition';

export type InProcessCheckpointHooks = {
  readonly currentPath?: () => Promise<string>;
  readonly relaunchAfterRestore?: (path?: string) => Promise<void>;
};

function parseStorageMap(raw: string | undefined): Record<string, string> {
  if (raw === undefined || raw.length === 0) return {};
  const parsed: unknown = JSON.parse(raw);
  return isStringRecord(parsed) ? { ...parsed } : {};
}

function isStructuredStorage(
  kv: Readonly<Record<string, string>>
): kv is Readonly<{ local: string; session: string; path?: string }> {
  return typeof kv['local'] === 'string' && typeof kv['session'] === 'string';
}

export function inProcessCheckpoint(
  harness: Harness,
  actorId: string,
  hooks?: InProcessCheckpointHooks
): ActorCheckpointPort {
  return {
    capture: async () => {
      const handle = harness.clientSql(actorId);
      const sql =
        handle === undefined ? new Uint8Array() : await handle.exportBytes();
      const storage = dumpProductHarnessClientStorage(
        harness.clientNamespace(actorId)
      );
      const path = (await hooks?.currentPath?.()) ?? '/';
      return {
        sql,
        kv: {
          local: JSON.stringify(storage.local),
          session: JSON.stringify(storage.session),
          path,
        },
      };
    },
    restore: async (checkpoint) => {
      const namespace = harness.clientNamespace(actorId);
      let restoredPath: string | undefined;
      if (isStructuredStorage(checkpoint.kv)) {
        restoreProductHarnessClientStorage(namespace, {
          local: parseStorageMap(checkpoint.kv.local),
          session: parseStorageMap(checkpoint.kv.session),
        });
        const candidate = checkpoint.kv.path;
        if (
          typeof candidate === 'string' &&
          candidate.startsWith('/') &&
          !candidate.startsWith('//')
        ) {
          restoredPath = candidate;
        }
      } else {
        restoreProductHarnessClientDurable(namespace, { ...checkpoint.kv });
      }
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
      if (hooks?.relaunchAfterRestore !== undefined) {
        await hooks.relaunchAfterRestore(restoredPath);
      }
    },
  };
}
