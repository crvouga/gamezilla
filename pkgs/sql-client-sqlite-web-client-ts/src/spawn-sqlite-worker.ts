// @io-wall-ok

import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import { SQLITE_WORKER_URL } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import { createSqliteWorkerSlot } from './sqlite-worker-slot';

export const DEFAULT_SQLITE_WORKER_URL = SQLITE_WORKER_URL;

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  return new Worker(workerUrl, { type: 'module', name });
}

const defaultSlot = createSqliteWorkerSlot((name) =>
  startWorker(DEFAULT_SQLITE_WORKER_URL, name)
);

/** Boot the page's first sqlite-wasm worker before any database is opened. */
export function warmSqliteWorker(): void {
  if (typeof Worker === 'undefined') return;
  defaultSlot.warm();
}

/** Free the warm worker when this page did not need to open a database. */
export function discardWarmSqliteWorker(): void {
  defaultSlot.discard();
}

/** Assets are emitted by the `sqliteWebAssets` Vite plugin, not the app bundle. */
export function spawnSqliteWorker(
  dbName: string,
  workerUrl = DEFAULT_SQLITE_WORKER_URL
): SqliteWorkerHandle {
  if (workerUrl === DEFAULT_SQLITE_WORKER_URL) return defaultSlot.spawn(dbName);
  return startWorker(workerUrl, `sqlite:${dbName}`);
}
