// @io-wall-ok dynamic
import {
  indexedDbSnapshotStore,
  type SnapshotStore,
} from '@pkgs/sql-client-sqlite-web-client-ts/indexed-db-snapshot-store';
import {
  isOpfsSahPoolSupported,
  OpfsSahPoolBackend,
} from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import { SnapshotSqliteBackend } from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-sqlite-backend';
import type { Sqlite3Static } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type { SqliteWorkerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/protocol';
import type { SqliteWorkerBackend } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { createSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { attachInitializingSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-startup';
import { sqliteWorkerUsesSnapshot } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

function openSnapshotStore(): SnapshotStore | undefined {
  if (typeof location === 'undefined') return undefined;
  if (!sqliteWorkerUsesSnapshot(location.href)) return undefined;
  return indexedDbSnapshotStore();
}

function pickBackend(
  sqlite3: Sqlite3Static,
  store: SnapshotStore | undefined
): SqliteWorkerBackend {
  if (store !== undefined) return new SnapshotSqliteBackend(sqlite3, store);
  if (isOpfsSahPoolSupported()) return new OpfsSahPoolBackend(sqlite3);
  throw new Error('Durable SQLite requires OPFS sync access handles');
}

const workerScope: SqliteWorkerPort = globalThis;

attachInitializingSqliteWorkerHost(workerScope, async () => {
  const store = openSnapshotStore();
  const sqlite3 = await sqlite3InitModule();
  return createSqliteWorkerHost(pickBackend(sqlite3, store));
});
