import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { HarnessOpfsStore } from '@pkgs/sql-client-sqlite-web-shared-ts/harness-opfs-sql-owner';
import { createHarnessOpfsSqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/harness-opfs-sql-owner';
import { createMemorySqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/memory-sql-owner';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import type { SqlClientWebState } from './types';
import { HARNESS_DB_NAME, requireStore } from './types';

type SnapshottingClient = SqlClient & {
  exportDatabaseBytes?: () => Uint8Array;
  importDatabaseBytes?: (bytes: Uint8Array) => void;
};

export function persistImage(
  state: SqlClientWebState,
  client: SqlClient
): void {
  const snapshotting = client as SnapshottingClient;
  if (typeof snapshotting.exportDatabaseBytes !== 'function') return;
  requireStore(state).image = snapshotting.exportDatabaseBytes();
}

function memoryBackedOwner(store: HarnessOpfsStore): SqlOwner {
  const inner = createMemorySqlOwner({ dbName: HARNESS_DB_NAME });
  return {
    open: async () => {
      const client = (await inner.open()) as SnapshottingClient;
      const image = store.image;
      if (image !== null && typeof client.importDatabaseBytes === 'function') {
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

export function createTabOwner(state: SqlClientWebState): SqlOwner {
  const store = requireStore(state);
  const inner =
    state.backend === 'mockingbird-sqlite'
      ? memoryBackedOwner(store)
      : createHarnessOpfsSqlOwner({ dbName: HARNESS_DB_NAME, store });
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
