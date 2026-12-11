// @io-wall-ok timers
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { yieldWhileHidden } from '@pkgs/sql-client-sqlite-web-client-ts/connection-gate';
import type { OwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import { createWebSqlClient } from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import { createBrokerCore } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import { liveSqlDbHostSuccessor } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-db-host-protocol';
import { sql } from '@pkgs/sql-root-shared-ts/sql';

const SELECT = sql<{ kept: number }>`SELECT 1 AS kept`;

type FakePort = {
  onmessage: ((event: { data: unknown }) => void) | null;
  start: () => void;
  close: () => void;
  postMessage: (message: unknown) => void;
};

function installSharedWorker(): void {
  const broker = createBrokerCore({
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    now: () => 0,
  });
  let ports = 0;
  class FakeSharedWorker {
    onerror: unknown = null;
    readonly port: FakePort;
    constructor() {
      const id = `port_${++ports}`;
      const port: FakePort = {
        onmessage: null,
        start: () => undefined,
        close: () => undefined,
        postMessage: (message) =>
          queueMicrotask(() => broker.handleMessage(id, message)),
      };
      broker.attachPort({
        id,
        postMessage: (message) =>
          queueMicrotask(() => port.onmessage?.({ data: message })),
      });
      this.port = port;
    }
  }
  Object.assign(globalThis, { SharedWorker: FakeSharedWorker });
}

function fakeDocument() {
  const listeners = new Set<() => void>();
  const initial: { visibilityState: DocumentVisibilityState } = {
    visibilityState: 'visible',
  };
  const target = {
    ...initial,
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') listeners.add(listener);
    },
  };
  return {
    target,
    show: (state: DocumentVisibilityState) => {
      target.visibilityState = state;
      for (const listener of listeners) listener();
    },
  };
}

const original = new Map<string, PropertyDescriptor | undefined>();
const GLOBALS = ['window', 'location', 'BroadcastChannel', 'SharedWorker'];

function openPage(
  answer: () => Promise<readonly Record<string, unknown>[]> = async () => [
    { kept: 1 },
  ]
) {
  const { clock, timers } = createHarnessClock();
  const document = fakeDocument();
  Object.assign(globalThis, {
    window: { document: document.target, addEventListener: () => undefined },
  });
  let open = false;
  const runtime: OwnerRuntime = {
    dbName: 'app',
    open: async () => {
      open = true;
    },
    close: async () => {
      open = false;
    },
    release: () => {
      open = false;
    },
    getClient: () => {
      throw new Error('not used');
    },
    handleRequest: async (request) => ({
      id: request.id,
      ok: true,
      result: await answer(),
    }),
    onChanged: () => () => undefined,
    resetDatabase: async () => undefined,
    hasActiveTx: () => false,
  };
  const client = createWebSqlClient('app', {
    timers,
    wipeChannel: 'wipe',
    logger: createNoopLogger(),
    sharedWorkerUrl: '/db-host-shared-worker.js',
    createOwnerRuntime: () => runtime,
  });
  return { client, clock, show: document.show, isOpen: () => open };
}

async function settle(): Promise<void> {
  await Bun.sleep(0);
  await Bun.sleep(0);
}

function useFakeBrowser(): void {
  beforeEach(() => {
    for (const name of GLOBALS)
      original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Reflect.deleteProperty(globalThis, 'BroadcastChannel');
    Reflect.deleteProperty(globalThis, 'location');
    installSharedWorker();
  });

  afterEach(() => {
    for (const [name, descriptor] of original) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, descriptor);
    }
  });
}

describe('a hidden page without a freeze event', () => {
  useFakeBrowser();

  // regression: safari-suspended-tab-holds-local-database
  test('hands the database to the next page', async () => {
    const first = openPage();
    await first.client.connect();
    expect(first.isOpen()).toBe(true);

    first.show('hidden');
    await settle();
    expect(first.isOpen()).toBe(false);

    const next = openPage();
    await next.client.connect();
    expect(next.client.isOwner()).toBe(true);
  });

  test('reopens on return and reports what changed while away', async () => {
    const page = openPage();
    await page.client.connect();
    let changes = 0;
    page.client.onChanged(() => {
      changes += 1;
    });

    page.show('hidden');
    await settle();
    page.show('visible');
    await settle();

    expect(page.isOpen()).toBe(true);
    expect(changes).toBe(1);
    expect(await page.client.query(SELECT)).toEqual([{ kept: 1 }]);
  });
});

describe('work around a hidden page', () => {
  useFakeBrowser();

  test('finishes work in progress before handing over', async () => {
    const answered =
      Promise.withResolvers<readonly Record<string, unknown>[]>();
    const page = openPage(() => answered.promise);
    await page.client.connect();
    const reading = page.client.query(SELECT);
    await settle();

    page.show('hidden');
    await settle();
    expect(page.isOpen()).toBe(true);

    answered.resolve([{ kept: 1 }]);
    expect(await reading).toEqual([{ kept: 1 }]);
    page.clock.advance(1_000);
    await settle();
    expect(page.isOpen()).toBe(false);
  });

  test('work started while hidden still runs, then hands over again', async () => {
    const page = openPage();
    await page.client.connect();
    let changes = 0;
    page.client.onChanged(() => {
      changes += 1;
    });
    page.show('hidden');
    await settle();

    expect(await page.client.query(SELECT)).toEqual([{ kept: 1 }]);
    expect(changes).toBe(0);
    page.clock.advance(1_000);
    await settle();
    expect(page.isOpen()).toBe(false);
  });
});

test('a browser that reports freezing keeps its database while hidden', () => {
  const document = fakeDocument();
  const hidden: boolean[] = [];
  yieldWhileHidden(Object.assign(document.target, { onfreeze: null }), (next) =>
    hidden.push(next)
  );
  document.show('hidden');
  expect(hidden).toEqual([]);
});

test('a new page joins the newest broker other pages still use', () => {
  expect(liveSqlDbHostSuccessor(1, ['sql-db-host-v1:page:1'])).toBe(0);
  expect(
    liveSqlDbHostSuccessor(1, [
      'sql-db-host-v1:page:1',
      'sql-db-host-v1-successor-2:page:1',
      'sql-db-host-v1-successor-1:page:4',
      'sql-db-host-v2-successor-9:page:1',
    ])
  ).toBe(2);
});
