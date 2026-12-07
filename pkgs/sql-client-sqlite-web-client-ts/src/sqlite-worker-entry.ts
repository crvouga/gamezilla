// @io-wall-ok dynamic
import {
  isOpfsSahPoolSupported,
  OpfsSahPoolBackend,
} from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import type { Sqlite3Static } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type { SqliteWorkerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/protocol';
import type { SqliteWorkerBackend } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { createSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { attachInitializingSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-startup';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

function pickBackend(sqlite3: Sqlite3Static): SqliteWorkerBackend {
  if (isOpfsSahPoolSupported()) {
    return new OpfsSahPoolBackend(sqlite3);
  }
  throw new Error('Durable SQLite requires OPFS sync access handles');
}

const workerScope: SqliteWorkerPort = globalThis;

attachInitializingSqliteWorkerHost(workerScope, async () => {
  const sqlite3 = await sqlite3InitModule();
  return createSqliteWorkerHost(pickBackend(sqlite3));
});
