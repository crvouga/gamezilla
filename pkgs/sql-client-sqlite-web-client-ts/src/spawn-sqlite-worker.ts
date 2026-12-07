// @io-wall-ok process network

import type { SqliteWorkerHandle } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import {
  SQLITE_SNAPSHOT_WORKER_URL,
  SQLITE_WASM_URL,
  SQLITE_WORKER_FLAGS,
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

export const SNAPSHOT_WORKER_MARKER = 'globalThis.__iosSnapshotWorker=true;\n';

type QueuedPost = {
  readonly message: unknown;
  readonly transfer: Transferable[];
};

type BlobProxy = {
  worker: Worker | undefined;
  cancelled: boolean;
  sawSnapshot: boolean;
  queue: QueuedPost[];
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};

function snapshotWorkerHref(): string {
  const query = [...SQLITE_WORKER_FLAGS, 'snapshot'].join('&');
  return `https://localhost/sql-workers/sqlite-worker.js?${query}`;
}

export function snapshotWorkerScript(source: string): string {
  const href = JSON.stringify(snapshotWorkerHref());
  const rewritten = source
    .replaceAll('globalThis.location.href', href)
    .replaceAll('import.meta.url', href);
  return `${SNAPSHOT_WORKER_MARKER}${rewritten}`;
}

function isSnapshotStoreMessage(message: unknown): boolean {
  if (typeof message !== 'object' || message === null) return false;
  return 'kind' in message && message.kind === 'snapshot-store';
}

export function orderedWorkerPosts(
  posts: readonly QueuedPost[]
): readonly QueuedPost[] {
  const first: QueuedPost[] = [];
  const rest: QueuedPost[] = [];
  for (const item of posts) {
    if (isSnapshotStoreMessage(item.message)) first.push(item);
    else rest.push(item);
  }
  return [...first, ...rest];
}

function postToWorker(worker: Worker, item: QueuedPost): void {
  worker.postMessage(item.message, item.transfer);
}

function drainSnapshotPosts(proxy: BlobProxy): void {
  const worker = proxy.worker;
  if (worker === undefined || !proxy.sawSnapshot || proxy.cancelled) return;
  const queued = proxy.queue;
  if (queued.length === 0) return;
  proxy.queue = [];
  for (const item of orderedWorkerPosts(queued)) postToWorker(worker, item);
}

function enqueueSnapshotPost(
  proxy: BlobProxy,
  message: unknown,
  transfer: Transferable[]
): void {
  if (proxy.cancelled) return;
  proxy.queue.push({ message, transfer });
  if (isSnapshotStoreMessage(message)) proxy.sawSnapshot = true;
  drainSnapshotPosts(proxy);
}

function bindBlobWorker(proxy: BlobProxy, worker: Worker): void {
  if (proxy.cancelled) {
    worker.terminate();
    return;
  }
  proxy.worker = worker;
  if (proxy.onmessage !== null) worker.onmessage = proxy.onmessage;
  if (proxy.onerror !== null) worker.onerror = proxy.onerror;
  drainSnapshotPosts(proxy);
}

function proxyHandle(proxy: BlobProxy): SqliteWorkerHandle {
  return {
    postMessage(message: unknown, transfer?: Transferable[]) {
      enqueueSnapshotPost(proxy, message, transfer ?? []);
    },
    get onmessage() {
      return proxy.onmessage;
    },
    set onmessage(handler) {
      proxy.onmessage = handler;
      const worker = proxy.worker;
      if (worker !== undefined) worker.onmessage = handler;
    },
    get onerror() {
      return proxy.onerror;
    },
    set onerror(handler) {
      proxy.onerror = handler;
      const worker = proxy.worker;
      if (worker !== undefined) worker.onerror = handler;
    },
    terminate() {
      proxy.cancelled = true;
      proxy.queue = [];
      proxy.worker?.terminate();
    },
  };
}

function failSnapshotProxy(proxy: BlobProxy): void {
  if (proxy.cancelled) return;
  proxy.cancelled = true;
  proxy.onerror?.(
    new ErrorEvent('error', { message: 'snapshot worker script' })
  );
}

async function readWorkerSource(): Promise<string> {
  if (typeof fetch !== 'function') throw new Error('snapshot worker script');
  const response = await fetch(SQLITE_SNAPSHOT_WORKER_URL);
  if (!response.ok) throw new Error('snapshot worker script');
  return response.text();
}

function openBlobWorker(source: string, name: string): Worker {
  const blob = new Blob([snapshotWorkerScript(source)], {
    type: 'text/javascript',
  });
  return new Worker(URL.createObjectURL(blob), { name });
}

function startSnapshotWorker(name: string): SqliteWorkerHandle {
  const proxy: BlobProxy = {
    worker: undefined,
    cancelled: false,
    sawSnapshot: false,
    queue: [],
    onmessage: null,
    onerror: null,
  };
  const channel = new MessageChannel();
  serveSnapshotPort(channel.port1);
  const handle = proxyHandle(proxy);
  void deliverSnapshotStore(handle, channel.port2);
  void readWorkerSource().then(
    (source) => {
      try {
        bindBlobWorker(proxy, openBlobWorker(source, name));
      } catch (error: unknown) {
        console.warn(error);
        failSnapshotProxy(proxy);
      }
    },
    () => {
      failSnapshotProxy(proxy);
    }
  );
  return handle;
}

function startWorker(workerUrl: string, name: string): SqliteWorkerHandle {
  if (workerUrl === SQLITE_SNAPSHOT_WORKER_URL) {
    const early = takeEarlySnapshotWorker();
    if (early !== undefined) return early;
    return startSnapshotWorker(name);
  }
  return new Worker(workerUrl, { type: 'module', name });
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
