import { afterEach, describe, expect, test } from 'bun:test';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createLeaderTransport } from '@pkgs/sql-client-sqlite-web-client-ts/db-host-leader';
import { createOwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import {
  createSharedWorkerTransport,
  type WebSqlTransport,
} from '@pkgs/sql-client-sqlite-web-client-ts/shared-worker-transport';
import { createBrokerCore } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import { createMemorySqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/memory-sql-owner';
import type { DbChangedNotify } from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

const parkedTimers: Timers = {
  setTimeout: () => 0,
  clearTimeout: () => undefined,
  setInterval: () => 0,
  clearInterval: () => undefined,
};

function installSharedWorker(): void {
  const broker = createBrokerCore({
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    now: () => 0,
  });
  let nextPortId = 0;
  class FakeSharedWorker {
    onerror: unknown = null;
    readonly port: {
      onmessage: ((event: { data: unknown }) => void) | null;
      start: () => void;
      close: () => void;
      postMessage: (message: unknown) => void;
    };
    constructor() {
      const id = `port_${++nextPortId}`;
      const port: FakeSharedWorker['port'] = {
        onmessage: null,
        start: () => undefined,
        close: () => undefined,
        postMessage: (message) => {
          queueMicrotask(() => broker.handleMessage(id, message));
        },
      };
      broker.attachPort({
        id,
        postMessage: (message) => {
          queueMicrotask(() => port.onmessage?.({ data: message }));
        },
      });
      this.port = port;
    }
  }
  Object.assign(globalThis, { SharedWorker: FakeSharedWorker });
}

function uninstallSharedWorker(): void {
  Reflect.deleteProperty(globalThis, 'SharedWorker');
}

function makeRuntimeFactory() {
  const logger = createNoopLogger();
  return ({
    dbName,
    timers,
  }: {
    readonly dbName: string;
    readonly timers: Timers;
  }) =>
    createOwnerRuntime({
      dbName,
      timers,
      logger,
      createOwner: () => createMemorySqlOwner({ dbName, logger }),
    });
}

function parseTxId(value: unknown): string {
  if (
    typeof value === 'object' &&
    value !== null &&
    'txId' in value &&
    typeof value.txId === 'string'
  ) {
    return value.txId;
  }
  throw new Error('Expected beginTx to return txId');
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

async function runInsertTx(
  transport: Pick<WebSqlTransport, 'request'>,
  id: string
): Promise<void> {
  const txId = parseTxId(await transport.request('beginTx', {}));
  await transport.request('txRun', {
    txId,
    sql: { sql: 'INSERT INTO items (id) VALUES (?)', values: [id] },
  });
  await transport.request('commitTx', { txId });
  await flushMicrotasks();
}

describe('local-write external db-changed filtering', () => {
  afterEach(uninstallSharedWorker);

  test('SharedWorkerTransport delivers db-changed to peer tabs without self-echoing own writes', async () => {
    installSharedWorker();
    const factory = makeRuntimeFactory();
    const open = () =>
      createSharedWorkerTransport({
        dbName: 'app',
        logger: createNoopLogger(),
        timers: parkedTimers,
        workerUrl: '/db-host-shared-worker.js',
        createOwnerRuntimeFn: factory,
      });
    const owner = open();
    const peer = open();
    const ownerChanges: DbChangedNotify[] = [];
    const peerChanges: DbChangedNotify[] = [];
    owner.onChanged((notify) => ownerChanges.push(notify));
    peer.onChanged((notify) => peerChanges.push(notify));
    try {
      expect((await owner.connect()).role).toBe('owner');
      expect((await peer.connect()).role).toBe('proxy');
      await owner.request('run', {
        sql: 'CREATE TABLE items (id TEXT PRIMARY KEY)',
        values: [],
      });
      await runInsertTx(owner, 'a');
      expect(ownerChanges).toHaveLength(0);
      expect(peerChanges.length).toBeGreaterThanOrEqual(2);

      peerChanges.length = 0;
      await runInsertTx(peer, 'b');
      expect(ownerChanges.length).toBeGreaterThanOrEqual(1);
      expect(peerChanges).toHaveLength(0);
    } finally {
      peer.leaveOnUnload();
      owner.leaveOnUnload();
    }
  });

  test('LeaderTransport does not self-echo own writes on owner onChanged listeners', async () => {
    const owner = createLeaderTransport({
      dbName: 'app-leader',
      timers: parkedTimers,
      tabId: 'tab-owner',
      createOwnerRuntime: makeRuntimeFactory(),
    });
    const ownerChanges: DbChangedNotify[] = [];
    owner.onChanged((notify) => ownerChanges.push(notify));
    try {
      expect((await owner.connect()).role).toBe('owner');
      await owner.request('run', {
        sql: 'CREATE TABLE items (id TEXT PRIMARY KEY)',
        values: [],
      });
      await runInsertTx(owner, 'a');
      expect(ownerChanges).toHaveLength(0);
    } finally {
      owner.leaveOnUnload();
    }
  });
});
