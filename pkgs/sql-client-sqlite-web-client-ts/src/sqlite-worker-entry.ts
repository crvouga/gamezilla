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

declare global {
  var __iosSnapshotWorker: boolean | undefined;
  var __iosSnapshotPort: PromiseLike<unknown> | undefined;
}

function wantsSnapshot(): boolean {
  if (globalThis.__iosSnapshotWorker === true) return true;
  if (typeof location === 'undefined') return false;
  return sqliteWorkerUsesSnapshot(location.href);
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  return 'then' in value && typeof value.then === 'function';
}

function bootSnapshotStore(): Promise<SnapshotStore> | undefined {
  const pending: unknown = globalThis.__iosSnapshotPort;
  if (!isThenable(pending)) return undefined;
  return Promise.resolve(pending).then((value) => {
    if (!(value instanceof MessagePort)) {
      throw new Error('snapshot worker port is missing');
    }
    return messagePortSnapshotStore(value);
  });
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
  const booted = bootSnapshotStore();
  if (booted !== undefined) return booted;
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
