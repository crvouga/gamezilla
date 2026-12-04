import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { HarnessOpfsStore } from '@pkgs/sql-client-sqlite-web-shared-ts/harness-opfs-sql-owner';
import { createHarnessOpfsSqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/harness-opfs-sql-owner';
import { createMemorySqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/memory-sql-owner';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import type { SqlClientWebState } from './types';
import { HARNESS_DB_NAME, requireStore } from './types';

type SnapshotExporter = SqlClient & {
  exportDatabaseBytes: () => Uint8Array;
};

type SnapshotImporter = SqlClient & {
  importDatabaseBytes: (bytes: Uint8Array) => void;
};

function isSnapshotExporter(client: SqlClient): client is SnapshotExporter {
  return (
    'exportDatabaseBytes' in client &&
    typeof client.exportDatabaseBytes === 'function'
  );
}

function isSnapshotImporter(client: SqlClient): client is SnapshotImporter {
  return (
    'importDatabaseBytes' in client &&
    typeof client.importDatabaseBytes === 'function'
  );
}

export function persistImage(
  state: SqlClientWebState,
  client: SqlClient
): void {
  if (!isSnapshotExporter(client)) return;
  requireStore(state).image = client.exportDatabaseBytes();
}

function memoryBackedOwner(store: HarnessOpfsStore, logger: Logger): SqlOwner {
  const inner = createMemorySqlOwner({ dbName: HARNESS_DB_NAME, logger });
  return {
    open: async () => {
      const client = await inner.open();
      const image = store.image;
      if (image !== null && isSnapshotImporter(client)) {
        client.importDatabaseBytes(image);
      }
      return client;
    },
    close: () => inner.close(),
    release: () => inner.release(),
    resetStore: async () => {
      store.image = null;
      store.corrupt = false;
      await inner.resetStore();
    },
  };
}

export function createTabOwner(
  state: SqlClientWebState,
  logger: Logger
): SqlOwner {
  const store = requireStore(state);
  const inner =
    state.backend === 'mockingbird-sqlite'
      ? memoryBackedOwner(store, logger)
      : createHarnessOpfsSqlOwner({ dbName: HARNESS_DB_NAME, store, logger });
  return {
    open: () => inner.open(),
    close: () => inner.close(),
    release: () => inner.release(),
    resetStore: async () => {
      state.wipes += 1;
      if (!store.corrupt) state.readableWipes += 1;
      state.expected.clear();
      state.appliedEpoch = 0;
      await inner.resetStore();
    },
  };
}
