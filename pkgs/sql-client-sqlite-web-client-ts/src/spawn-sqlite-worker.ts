// @io-wall-ok process

import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import {
  SQLITE_SNAPSHOT_WORKER_URL,
  SQLITE_WORKER_URL,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import { serveSnapshotPort } from './snapshot-store-host';
import type { SqliteWorkerSlot, WarmFailure } from './sqlite-worker-slot';
import { createSqliteWorkerSlot } from './sqlite-worker-slot';

export const DEFAULT_SQLITE_WORKER_URL = SQLITE_WORKER_URL;

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  const worker = new Worker(workerUrl, { type: 'module', name });
  if (workerUrl === SQLITE_SNAPSHOT_WORKER_URL) {
    const channel = new MessageChannel();
    serveSnapshotPort(channel.port1);
    worker.postMessage({ kind: 'snapshot-store' }, [channel.port2]);
  }
  return worker;
}

const defaultSlot = createSqliteWorkerSlot((name) =>
  startWorker(DEFAULT_SQLITE_WORKER_URL, name)
);

const snapshotSlot = createSqliteWorkerSlot((name) =>
  startWorker(SQLITE_SNAPSHOT_WORKER_URL, name)
);

function slotFor(workerUrl: string): SqliteWorkerSlot | undefined {
  if (workerUrl === DEFAULT_SQLITE_WORKER_URL) return defaultSlot;
  if (workerUrl === SQLITE_SNAPSHOT_WORKER_URL) return snapshotSlot;
  return undefined;
}

export function warmSqliteWorker(snapshot = false): WarmFailure | null {
  if (typeof Worker === 'undefined') return null;
  const slot = snapshot ? snapshotSlot : defaultSlot;
  return slot.warm();
}

export function discardWarmSqliteWorker(): void {
  defaultSlot.discard();
  snapshotSlot.discard();
}

export function spawnSqliteWorker(
  dbName: string,
  workerUrl = DEFAULT_SQLITE_WORKER_URL
): SqliteWorkerHandle {
  const slot = slotFor(workerUrl);
  if (slot !== undefined) return slot.spawn(dbName);
  return startWorker(workerUrl, `sqlite:${dbName}`);
}
