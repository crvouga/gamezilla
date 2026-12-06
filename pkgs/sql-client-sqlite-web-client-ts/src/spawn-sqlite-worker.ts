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

export function snapshotWorkerBootstrap(href: string): string {
  const load = JSON.stringify(href);
  return [
    'globalThis.__iosSnapshotWorker=true;',
    'globalThis.__iosSnapshotPort=new Promise(function(resolve){',
    'addEventListener("message",function onFirst(event){',
    'var port=event.ports&&event.ports[0];',
    'if(!port)return;',
    'removeEventListener("message",onFirst);',
    'resolve(port);',
    '});',
    '});',
    `await import(${load});`,
  ].join('');
}

function directWorker(workerUrl: string, name: string): Worker {
  return new Worker(workerUrl, { type: 'module', name });
}

function openSnapshotWorker(workerUrl: string, name: string): Worker {
  if (typeof location === 'undefined') return directWorker(workerUrl, name);
  if (typeof URL.createObjectURL !== 'function') {
    return directWorker(workerUrl, name);
  }
  const href = new URL(workerUrl, location.href).href;
  const blob = new Blob([snapshotWorkerBootstrap(href)], {
    type: 'text/javascript',
  });
  return new Worker(URL.createObjectURL(blob), { type: 'module', name });
}

function bootSnapshotWorker(workerUrl: string, name: string): Worker {
  const worker = openSnapshotWorker(workerUrl, name);
  const channel = new MessageChannel();
  serveSnapshotPort(channel.port1);
  worker.postMessage({ kind: 'snapshot-store' }, [channel.port2]);
  return worker;
}

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  if (workerUrl !== SQLITE_SNAPSHOT_WORKER_URL) {
    return directWorker(workerUrl, name);
  }
  const early = takeEarlySnapshotWorker();
  if (early !== undefined) return early;
  return bootSnapshotWorker(workerUrl, name);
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
