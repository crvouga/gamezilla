// @io-wall-ok process network

import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import {
  SQLITE_SNAPSHOT_WORKER_URL,
  SQLITE_WASM_URL,
  SQLITE_WORKER_URL,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import { serveSnapshotPort } from './snapshot-store-host';
import type { SqliteWorkerSlot, WarmFailure } from './sqlite-worker-slot';
import { createSqliteWorkerSlot } from './sqlite-worker-slot';

export const DEFAULT_SQLITE_WORKER_URL = SQLITE_WORKER_URL;

type SnapshotWarm = {
  readonly worker: Worker;
  readonly port: MessagePort;
  readonly failed?: boolean;
};

declare global {
  var __iosSnapshotWarm: SnapshotWarm | undefined;
}

function isSnapshotWarm(value: unknown): value is SnapshotWarm {
  if (typeof value !== 'object' || value === null) return false;
  if (!('worker' in value) || !('port' in value)) return false;
  const worker: unknown = value.worker;
  const port: unknown = value.port;
  if (typeof Worker === 'undefined' || !(worker instanceof Worker)) {
    return false;
  }
  return typeof MessagePort !== 'undefined' && port instanceof MessagePort;
}

function takeEarlySnapshotWorker(): SqliteWorkerHandle | undefined {
  const candidate: unknown = globalThis.__iosSnapshotWarm;
  globalThis.__iosSnapshotWarm = undefined;
  if (!isSnapshotWarm(candidate)) return undefined;
  if (candidate.failed === true) {
    candidate.worker.terminate();
    return undefined;
  }
  serveSnapshotPort(candidate.port);
  return candidate.worker;
}

type SnapshotTarget = {
  postMessage(message: unknown, transfer: Transferable[]): void;
};

async function readSnapshotWasm(): Promise<ArrayBuffer | undefined> {
  if (typeof fetch !== 'function') return undefined;
  const response = await fetch(SQLITE_WASM_URL);
  if (!response.ok) return undefined;
  return response.arrayBuffer();
}

function postSnapshotStore(
  worker: SnapshotTarget,
  port: MessagePort,
  wasm: ArrayBuffer | undefined
): void {
  if (wasm === undefined) {
    worker.postMessage({ kind: 'snapshot-store' }, [port]);
    return;
  }
  worker.postMessage({ kind: 'snapshot-store', wasm }, [port, wasm]);
}

export function deliverSnapshotStore(
  worker: SnapshotTarget,
  port: MessagePort,
  readWasm: () => Promise<ArrayBuffer | undefined> = readSnapshotWasm
): Promise<void> {
  return readWasm().then(
    (wasm) => postSnapshotStore(worker, port, wasm),
    () => postSnapshotStore(worker, port, undefined)
  );
}

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  if (workerUrl === SQLITE_SNAPSHOT_WORKER_URL) {
    const early = takeEarlySnapshotWorker();
    if (early !== undefined) return early;
  }
  const worker = new Worker(workerUrl, { type: 'module', name });
  if (workerUrl === SQLITE_SNAPSHOT_WORKER_URL) {
    const channel = new MessageChannel();
    serveSnapshotPort(channel.port1);
    void deliverSnapshotStore(worker, channel.port2);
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
