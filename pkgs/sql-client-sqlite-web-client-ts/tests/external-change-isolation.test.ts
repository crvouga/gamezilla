// @io-wall-ok network
import { afterEach, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createLeaderTransport } from '@pkgs/sql-client-sqlite-web-client-ts/db-host-leader';
import { createOwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import {
  createSharedWorkerTransport,
  type WebSqlTransport,
} from '@pkgs/sql-client-sqlite-web-client-ts/shared-worker-transport';
import { createBrokerCore } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import type { DbChangedNotify } from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

const logger = createNoopLogger();
const originalSharedWorker = globalThis.SharedWorker;
const originalBroadcastChannel = globalThis.BroadcastChannel;

function installFakeSharedWorker(): void {
  const broker = createBrokerCore({
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    now: () => 0,
  });
  let nextPort = 0;
  function FakeSharedWorker(this: {
    onerror: unknown;
    port: {
      onmessage: ((event: { data: unknown }) => void) | null;
      start: () => void;
      close: () => void;
      postMessage: (message: unknown) => void;
    };
  }) {
    const id = `p${++nextPort}`;
    const port: {
      onmessage: ((event: { data: unknown }) => void) | null;
      start: () => void;
      close: () => void;
      postMessage: (message: unknown) => void;
    } = {
      onmessage: null,
      start: () => undefined,
      close: () => broker.detachPort(id),
      postMessage: (message: unknown) => {
        queueMicrotask(() => broker.handleMessage(id, message));
      },
    };
    broker.attachPort({
      id,
      postMessage: (message) => {
        queueMicrotask(() => port.onmessage?.({ data: message }));
      },
      close: () => undefined,
    });
    this.onerror = null;
    this.port = port;
  }
  Object.assign(globalThis, { SharedWorker: FakeSharedWorker });
}

type FakeChannelInstance = {
  name: string;
  onmessage: ((event: { data: unknown }) => void) | null;
  closed: boolean;
  postMessage: (data: unknown) => void;
  close: () => void;
};

function installFakeBroadcastChannel(): void {
  const channels = new Map<string, Set<FakeChannelInstance>>();
  function FakeBroadcastChannel(this: FakeChannelInstance, name: string) {
    let group = channels.get(name);
    if (group === undefined) {
      group = new Set();
      channels.set(name, group);
    }
    this.name = name;
    this.onmessage = null;
    this.closed = false;
    this.postMessage = (data: unknown) => {
      if (this.closed) return;
      for (const peer of channels.get(this.name) ?? []) {
        if (peer === this || peer.closed) continue;
        queueMicrotask(() => peer.onmessage?.({ data }));
      }
    };
    this.close = () => {
      this.closed = true;
      channels.get(this.name)?.delete(this);
    };
    group.add(this);
  }
  Object.assign(globalThis, { BroadcastChannel: FakeBroadcastChannel });
}

function createInMemoryOwnerFactory() {
  const sqlite = SqlClientImplMockingbirdSqlite.open();
  return ({
    dbName,
    timers,
  }: {
    readonly dbName: string;
    readonly timers: ReturnType<typeof createHarnessClock>['timers'];
  }) =>
    createOwnerRuntime({
      dbName,
      timers,
      logger,
      createOwner: () => ({
        open: async () => {
          await sqlite.connect();
          return sqlite;
        },
        close: () => Promise.resolve(),
        release: () => undefined,
        resetStore: () => Promise.resolve(),
      }),
    });
}

function readTxId(value: unknown): string {
  if (
    typeof value === 'object' &&
    value !== null &&
    'txId' in value &&
    typeof value.txId === 'string'
  ) {
    return value.txId;
  }
  throw new Error('beginTx did not return a txId');
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

async function commitInsert(
  transport: Pick<WebSqlTransport, 'request'>,
  id: string
): Promise<void> {
  const txId = readTxId(await transport.request('beginTx', {}));
  await transport.request('txRun', {
    txId,
    sql: { sql: 'INSERT INTO items (id) VALUES (?)', values: [id] },
  });
  await transport.request('commitTx', { txId });
  await flushMicrotasks();
}

function makeWorkerTabs() {
  installFakeSharedWorker();
  const { timers } = createHarnessClock();
  const ownerFactory = createInMemoryOwnerFactory();
  const makeTab = () =>
    createSharedWorkerTransport({
      dbName: 'app',
      logger,
      timers,
      workerUrl: '/fake-worker.js',
      createOwnerRuntimeFn: ownerFactory,
    });
  return { owner: makeTab(), proxyA: makeTab(), proxyB: makeTab() };
}

afterEach(() => {
  Object.assign(globalThis, {
    SharedWorker: originalSharedWorker,
    BroadcastChannel: originalBroadcastChannel,
  });
});

test('SharedWorkerTransport notifies only peer tabs on owner and proxy commits', async () => {
  const { owner, proxyA, proxyB } = makeWorkerTabs();
  const ownerEvents: DbChangedNotify[] = [];
  const proxyAEvents: DbChangedNotify[] = [];
  const proxyBEvents: DbChangedNotify[] = [];
  owner.onChanged((n) => ownerEvents.push(n));
  proxyA.onChanged((n) => proxyAEvents.push(n));
  proxyB.onChanged((n) => proxyBEvents.push(n));
  try {
    expect((await owner.connect()).role).toBe('owner');
    expect((await proxyA.connect()).role).toBe('proxy');
    expect((await proxyB.connect()).role).toBe('proxy');
    await owner.request('run', {
      sql: 'CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY)',
      values: [],
    });
    await flushMicrotasks();
    ownerEvents.length = 0;
    proxyAEvents.length = 0;
    proxyBEvents.length = 0;

    await commitInsert(owner, 'from-owner');
    expect(ownerEvents).toHaveLength(0);
    expect(proxyAEvents).toHaveLength(1);
    expect(proxyBEvents).toHaveLength(1);

    proxyAEvents.length = 0;
    proxyBEvents.length = 0;
    await commitInsert(proxyA, 'from-proxyA');
    expect(ownerEvents).toHaveLength(1);
    expect(proxyAEvents).toHaveLength(0);
    expect(proxyBEvents).toHaveLength(1);
  } finally {
    owner.leaveOnUnload();
    proxyA.leaveOnUnload();
    proxyB.leaveOnUnload();
  }
});

test('LeaderTransport does not fire onChanged for the owner tab own writes', async () => {
  installFakeBroadcastChannel();
  const { timers } = createHarnessClock();
  const owner = createLeaderTransport({
    dbName: 'app-leader',
    timers,
    tabId: 'tab-owner',
    createOwnerRuntime: createInMemoryOwnerFactory(),
  });
  const ownerEvents: DbChangedNotify[] = [];
  owner.onChanged((n) => ownerEvents.push(n));
  try {
    expect((await owner.connect()).role).toBe('owner');
    await owner.request('run', {
      sql: 'CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY)',
      values: [],
    });
    await commitInsert(owner, 'a');
    expect(ownerEvents).toHaveLength(0);
  } finally {
    owner.leaveOnUnload();
  }
});
