// @io-wall-ok timers
import { afterEach, describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { OwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import { createWebSqlClient } from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import {
  CONNECT_HANDSHAKE_ATTEMPTS,
  CONNECT_HANDSHAKE_TIMEOUT_MS,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

type Port = {
  onmessage: ((event: { data: unknown }) => void) | null;
  workerName: string;
  closed: boolean;
};

function installSharedWorker(silentConnections: number) {
  const ports: Port[] = [];
  class FakeSharedWorker {
    onerror: unknown = null;
    readonly port: Port & {
      start: () => void;
      close: () => void;
      postMessage: (message: { id: string; op: string }) => void;
    };
    constructor(_url: string, options: { readonly name: string }) {
      const index = ports.length;
      const port: FakeSharedWorker['port'] = {
        onmessage: null,
        workerName: options.name,
        closed: false,
        start: () => undefined,
        close: () => {
          port.closed = true;
        },
        postMessage: (message: { id: string; op: string }) => {
          if (message.op !== 'connect' || index < silentConnections) return;
          queueMicrotask(() =>
            port.onmessage?.({
              data: { id: message.id, ok: true, result: { role: 'proxy' } },
            })
          );
        },
      };
      ports.push(port);
      this.port = port;
    }
  }
  Object.assign(globalThis, { SharedWorker: FakeSharedWorker });
  return ports;
}

function unusedOwnerRuntime(): OwnerRuntime {
  const fail = (): never => {
    throw new Error('owner runtime is not used by this test');
  };
  return {
    dbName: 'app',
    open: async () => fail(),
    close: async () => fail(),
    release: fail,
    getClient: fail,
    handleRequest: async () => fail(),
    onChanged: fail,
    resetDatabase: async () => fail(),
    hasActiveTx: fail,
  };
}

function openClient(silentConnections: number) {
  const ports = installSharedWorker(silentConnections);
  const { clock, timers } = createHarnessClock();
  const client = createWebSqlClient('app', {
    timers,
    wipeChannel: 'wipe',
    logger: createNoopLogger(),
    sharedWorkerUrl: '/db-host-shared-worker.js',
    createOwnerRuntime: () => unusedOwnerRuntime(),
  });
  const connectAfter = async (waitMs: number) => {
    const attempt = client.connect();
    const settled = attempt.then(
      () => 'connected' as const,
      (error: unknown) => error
    );
    for (let waited = 0; waited < waitMs; waited += 1_000) {
      await Bun.sleep(0);
      clock.advance(1_000);
    }
    return settled;
  };
  return { ports, connectAfter };
}

describe('connecting to the database broker', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'SharedWorker');
  });

  // regression: local-database-connect-timed-out-on-resume
  test('a broker that stays silent is retried on a fresh connection', async () => {
    const { ports, connectAfter } = openClient(1);
    expect(await connectAfter(CONNECT_HANDSHAKE_TIMEOUT_MS)).toBe('connected');
    expect(ports).toHaveLength(2);
    expect(ports[0]?.closed).toBe(true);
    expect(ports[1]?.closed).toBe(false);
  });

  test('a broker that stays silent is replaced by a new one', async () => {
    const { ports, connectAfter } = openClient(1);
    expect(await connectAfter(CONNECT_HANDSHAKE_TIMEOUT_MS)).toBe('connected');
    expect(ports.map((port) => port.workerName)).toEqual([
      'sql-db-host-v1',
      'sql-db-host-v1-successor-1',
    ]);
  });

  // regression: local-database-connect-timed-out-on-resume
  test('a connection attempt that failed does not block the next attempt', async () => {
    const { ports, connectAfter } = openClient(CONNECT_HANDSHAKE_ATTEMPTS);
    const failure = await connectAfter(
      CONNECT_HANDSHAKE_TIMEOUT_MS * CONNECT_HANDSHAKE_ATTEMPTS
    );
    expect(failure).toBeInstanceOf(Error);
    expect(failure).toEqual(
      expect.objectContaining({
        message: expect.stringContaining('RPC timed out'),
      })
    );
    expect(ports.every((port) => port.closed)).toBe(true);
    expect(await connectAfter(CONNECT_HANDSHAKE_TIMEOUT_MS)).toBe('connected');
    expect(ports).toHaveLength(CONNECT_HANDSHAKE_ATTEMPTS + 1);
  });
});
