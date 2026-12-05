// @io-wall-ok process

import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import { SQLITE_WORKER_URL } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import type { WarmFailure } from './sqlite-worker-slot';
import { createSqliteWorkerSlot } from './sqlite-worker-slot';

export const DEFAULT_SQLITE_WORKER_URL = SQLITE_WORKER_URL;

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  return new Worker(workerUrl, { type: 'module', name });
}

const defaultSlot = createSqliteWorkerSlot((name) =>
  startWorker(DEFAULT_SQLITE_WORKER_URL, name)
);

export function warmSqliteWorker(): WarmFailure | null {
  if (typeof Worker === 'undefined') return null;
  return defaultSlot.warm();
}

export function discardWarmSqliteWorker(): void {
  defaultSlot.discard();
}

export function spawnSqliteWorker(
  dbName: string,
  workerUrl = DEFAULT_SQLITE_WORKER_URL
): SqliteWorkerHandle {
  if (workerUrl === DEFAULT_SQLITE_WORKER_URL) return defaultSlot.spawn(dbName);
  return startWorker(workerUrl, `sqlite:${dbName}`);
}
