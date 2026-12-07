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
import {
  sqliteWorkerUsesSnapshot,
  wasmBytesFromSnapshotMessage,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

declare global {
  var __iosSnapshotWorker: boolean | undefined;
}

type SnapshotHandshake = {
  readonly store: SnapshotStore;
  readonly wasm: Uint8Array | undefined;
};

type SqliteWasmInit = (options?: {
  readonly wasmBinary: Uint8Array;
}) => Promise<Sqlite3Static>;

function markedSnapshotWorker(): boolean {
  return globalThis.__iosSnapshotWorker === true;
}

function wantsSnapshot(): boolean {
  if (markedSnapshotWorker()) return true;
  if (typeof location === 'undefined') return false;
  return sqliteWorkerUsesSnapshot(location.href);
}

function acceptSnapshotPort(
  scope: SqliteWorkerPort,
  sql: SqliteWorkerPort['onmessage'],
  resolve: (handshake: SnapshotHandshake) => void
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
    resolve({
      store: messagePortSnapshotStore(port),
      wasm: wasmBytesFromSnapshotMessage(event.data),
    });
  };
}

function snapshotFromHandshake(
  scope: SqliteWorkerPort
): Promise<SnapshotHandshake | undefined> {
  if (!wantsSnapshot()) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    queueMicrotask(() => {
      acceptSnapshotPort(scope, scope.onmessage, resolve);
    });
  });
}

function initSnapshotSqlite(
  wasm: Uint8Array | undefined
): Promise<Sqlite3Static> {
  const init: SqliteWasmInit = sqlite3InitModule;
  if (wasm === undefined) return init();
  return init({ wasmBinary: wasm });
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
  const handshake = await snapshotStore;
  const sqlite3 = await initSnapshotSqlite(handshake?.wasm);
  return createSqliteWorkerHost(pickBackend(sqlite3, handshake?.store));
});
