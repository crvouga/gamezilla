// @io-wall-ok dynamic
import {
  isOpfsSahPoolSupported,
  OpfsSahPoolBackend,
} from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import {
  SnapshotSqliteBackend,
  type SnapshotStore,
} from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-sqlite-backend';
import { messagePortSnapshotStore } from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-store-host';
import type { Sqlite3Static } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type { SqliteWorkerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/protocol';
import type { SqliteWorkerBackend } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { createSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { attachInitializingSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-startup';
import { sqliteWorkerUsesSnapshot } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

function wantsSnapshot(): boolean {
  if (typeof location === 'undefined') return false;
  return sqliteWorkerUsesSnapshot(location.href);
}

function acceptSnapshotPort(
  scope: SqliteWorkerPort,
  sql: SqliteWorkerPort['onmessage'],
  resolve: (store: SnapshotStore) => void
): void {
  let settled = false;
  scope.onmessage = (event) => {
    const port = event.ports[0];
    if (settled || port === undefined) {
      sql?.call(scope, event);
      return;
    }
    settled = true;
    scope.onmessage = sql;
    resolve(messagePortSnapshotStore(port));
  };
}

function snapshotFromHandshake(
  scope: SqliteWorkerPort
): Promise<SnapshotStore | undefined> {
  if (!wantsSnapshot()) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    queueMicrotask(() => {
      acceptSnapshotPort(scope, scope.onmessage, resolve);
    });
  });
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
const snapshotStore = snapshotFromHandshake(workerScope);

attachInitializingSqliteWorkerHost(workerScope, async () => {
  const store = await snapshotStore;
  const sqlite3 = await sqlite3InitModule();
  return createSqliteWorkerHost(pickBackend(sqlite3, store));
});
