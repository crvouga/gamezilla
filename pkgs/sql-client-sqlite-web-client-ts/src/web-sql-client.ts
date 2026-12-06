// @io-wall-ok network dynamic
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type {
  CreateOwnerRuntimeArgs,
  TransportOwnerRuntimeFactory,
} from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import { createOwnerRuntime } from '@pkgs/sql-client-sqlite-web-client-ts/owner-runtime';
import { DEFAULT_DB_HOST_SHARED_WORKER_URL } from '@pkgs/sql-client-sqlite-web-client-ts/recover-in-process';
import type { WebSqlTransport } from '@pkgs/sql-client-sqlite-web-client-ts/shared-worker-transport';
import {
  canUseSharedWorker,
  createSharedWorkerTransport,
  warmSharedWorkerHost,
} from '@pkgs/sql-client-sqlite-web-client-ts/shared-worker-transport';
import type { DbChangedNotify } from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  createRpcIdFactory,
  serializeSql,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import { createLeaderTransport } from './db-host-leader';
import {
  discardWarmSqliteWorker,
  warmSqliteWorker,
} from './spawn-sqlite-worker';

export type WebSqlClientOptions = {
  readonly timers: Timers;
  readonly wipeChannel: string;
  readonly logger: Logger;
  readonly sharedWorkerUrl?: string;
  readonly sqliteWorkerUrl?: string;
  readonly forceLeaderElection?: boolean;
  readonly tabId?: string;
  readonly createOwnerRuntime?: typeof createOwnerRuntime;
  readonly createOwner?: (args: { readonly dbName: string }) => SqlOwner;
  readonly migrate?: (client: SqlClient) => Promise<void>;
  readonly protocolVersion?: number;
};

export type WebSqlClient = SqlClient & {
  readonly dbName: string;
  isOwner: () => boolean;
  resetDatabase: () => Promise<void>;
  exportBytes: () => Promise<Uint8Array>;
  importBytes: (bytes: Uint8Array) => Promise<void>;
  onChanged: (listener: (notify: DbChangedNotify) => void) => () => void;
};

export function warmWebSqlClient(snapshot = false): void {
  warmSharedWorkerHost(DEFAULT_DB_HOST_SHARED_WORKER_URL, globalThis);
  warmSqliteWorker(snapshot);
}

const newTabId = createRpcIdFactory('tab');

function buildOwnerRuntimeFactory(
  options: WebSqlClientOptions
): TransportOwnerRuntimeFactory {
  const base = options.createOwnerRuntime ?? createOwnerRuntime;
  return (args) => {
    const ownerArgs: CreateOwnerRuntimeArgs = {
      dbName: args.dbName,
      timers: args.timers,
      logger: options.logger,
      ...(options.createOwner !== undefined
        ? { createOwner: options.createOwner }
        : {}),
      ...(options.migrate !== undefined ? { migrate: options.migrate } : {}),
      ...(options.sharedWorkerUrl !== undefined
        ? { sharedWorkerUrl: options.sharedWorkerUrl }
        : {}),
      ...(options.sqliteWorkerUrl !== undefined
        ? { sqliteWorkerUrl: options.sqliteWorkerUrl }
        : {}),
    };
    return base(ownerArgs);
  };
}

function pickTransport(
  dbName: string,
  options: WebSqlClientOptions
): WebSqlTransport {
  const forceLeader = options.forceLeaderElection === true;
  const createOwnerRuntimeFn = buildOwnerRuntimeFactory(options);
  const hasSharedWorker = !forceLeader && canUseSharedWorker(globalThis);
  if (hasSharedWorker) {
    try {
      return createSharedWorkerTransport({
        dbName,
        logger: options.logger,
        timers: options.timers,
        workerUrl: options.sharedWorkerUrl ?? DEFAULT_DB_HOST_SHARED_WORKER_URL,
        createOwnerRuntimeFn,
        ...(options.protocolVersion !== undefined
          ? { protocolVersion: options.protocolVersion }
          : {}),
      });
    } catch (error: unknown) {
      console.warn(
        '[createWebSqlClient] SharedWorker failed; falling back to leader election',
        error
      );
    }
  }
  const leader = createLeaderTransport({
    dbName,
    timers: options.timers,
    tabId: options.tabId ?? newTabId(),
    createOwnerRuntime: createOwnerRuntimeFn,
  });
  return {
    connect: () => leader.connect(),
    disconnect: () => leader.disconnect(),
    leaveOnUnload: () => leader.leaveOnUnload(),
    request: (op, payload, opts) => leader.request(op, payload, opts),
    onChanged: (listener) => leader.onChanged(listener),
    isOwner: () => leader.isOwner(),
    getOwnerRuntime: () => leader.getOwnerRuntime(),
  };
}

type PrepareWipeMessage = {
  readonly type: 'prepare-wipe';
  readonly requestId: string;
};

function onPrepareWipeMessage(
  client: WebSqlClient,
  wipeChannel: BroadcastChannel,
  data: PrepareWipeMessage
): void {
  void client.disconnect().finally(() => {
    wipeChannel.postMessage({
      type: 'wipe-ready',
      requestId: data.requestId,
    });
  });
}

function attachWipeChannelLifecycle(
  client: WebSqlClient,
  channelName: string
): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const wipeChannel = new BroadcastChannel(channelName);
  wipeChannel.onmessage = (event: MessageEvent<PrepareWipeMessage>) => {
    const data = event.data;
    if (data === null || typeof data !== 'object') return;
    if (data.type === 'prepare-wipe') {
      onPrepareWipeMessage(client, wipeChannel, data);
    }
  };
}

type PageLifecycleTarget = {
  addEventListener(
    type: 'pagehide' | 'pageshow',
    listener: (event: { readonly persisted: boolean }) => void
  ): void;
};

export function releaseOnPageHide(
  target: PageLifecycleTarget,
  client: Pick<WebSqlClient, 'disconnect'>,
  transport: Pick<WebSqlTransport, 'leaveOnUnload'>,
  reload: () => void
): void {
  target.addEventListener('pagehide', () => {
    transport.leaveOnUnload();
    void client.disconnect();
  });
  target.addEventListener('pageshow', (event) => {
    if (event.persisted) reload();
  });
}

type FreezeTarget = {
  addEventListener(type: 'freeze' | 'resume', listener: () => void): void;
};

export function releaseOnFreeze(
  target: FreezeTarget,
  client: Pick<WebSqlClient, 'disconnect'>,
  transport: Pick<WebSqlTransport, 'leaveOnUnload'>,
  reload: () => void
): void {
  let frozen = false;
  target.addEventListener('freeze', () => {
    frozen = true;
    transport.leaveOnUnload();
    void client.disconnect();
  });
  target.addEventListener('resume', () => {
    if (frozen) reload();
  });
}

function attachLifecycle(
  client: WebSqlClient,
  transport: WebSqlTransport,
  wipeChannel: string
): void {
  if (typeof window !== 'undefined') {
    const reload = () => {
      window.location.reload();
    };
    releaseOnPageHide(window, client, transport, reload);
    releaseOnFreeze(window.document, client, transport, reload);
    attachWipeChannelLifecycle(client, wipeChannel);
  }
}

function isObjectValue(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRowList<T extends Record<string, unknown>>(
  value: unknown
): value is T[] {
  return Array.isArray(value) && value.every(isObjectValue);
}

function parseRows<T extends Record<string, unknown>>(
  value: unknown,
  op: string
): T[] {
  if (!isRowList<T>(value)) {
    throw new Error(`${op} returned a value that is not a row list`);
  }
  return value;
}

function isRunResult(value: unknown): value is RunResult {
  if (!isObjectValue(value)) return false;
  const { changes, lastInsertRowid } = value;
  return typeof changes === 'number' && typeof lastInsertRowid === 'number';
}

function parseRunResult(value: unknown, op: string): RunResult {
  if (!isRunResult(value)) {
    throw new Error(`${op} returned no run result`);
  }
  return value;
}

function recordOf(value: unknown): Record<string, unknown> {
  return isObjectValue(value) ? value : {};
}

function parseStmtId(value: unknown): string {
  const { stmtId } = recordOf(value);
  if (typeof stmtId === 'string') return stmtId;
  throw new Error('prepare returned no statement id');
}

function parseTxId(value: unknown): string {
  const { txId } = recordOf(value);
  if (typeof txId === 'string') return txId;
  throw new Error('beginTx returned no transaction id');
}

function parseBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  throw new Error('exportBytes returned no byte image');
}

type PreparedEntry = {
  readonly sql: string;
  ready: Promise<string>;
  stmtId: string | null;
};

type PreparedCache = Map<string, PreparedEntry>;

function buildPrepared<T extends Record<string, unknown>>(args: {
  readonly transport: WebSqlTransport;
  readonly ensureConnected: () => Promise<void>;
  readonly query: Sql<T>;
  readonly cache: PreparedCache;
  readonly key: string;
}): PreparedStatement<T> {
  const { transport, ensureConnected, query, cache, key } = args;
  const ready = (async () => {
    await ensureConnected();
    const stmtId = parseStmtId(
      await transport.request('prepare', serializeSql(query))
    );
    const entry = cache.get(key);
    if (entry !== undefined) {
      cache.set(key, { ...entry, stmtId });
    }
    return stmtId;
  })();
  cache.set(key, { sql: query.sql, ready, stmtId: null });
  return {
    query: async (params?: Value[]) => {
      const stmtId = await ready;
      return parseRows<T>(
        await transport.request('stmtQuery', {
          stmtId,
          params: params ?? [],
        }),
        'stmtQuery'
      );
    },
    run: async (params?: Value[]) => {
      const stmtId = await ready;
      return parseRunResult(
        await transport.request('stmtRun', {
          stmtId,
          params: params ?? [],
        }),
        'stmtRun'
      );
    },
  };
}

async function runTransaction<T>(
  transport: WebSqlTransport,
  prepare: SqlClient['prepare'],
  fn: (tx: SqlClient) => Promise<T>,
  logger: Logger
): Promise<T> {
  const txId = parseTxId(await transport.request('beginTx', {}));
  const tx: SqlClient = {
    connect: () => Promise.resolve(),
    disconnect: () => Promise.resolve(),
    query: async <R extends Record<string, unknown>>(q: Sql<R>) =>
      parseRows<R>(
        await transport.request('txQuery', {
          txId,
          sql: serializeSql(q),
        }),
        'txQuery'
      ),
    run: async (q) =>
      parseRunResult(
        await transport.request('txRun', {
          txId,
          sql: serializeSql(q),
        }),
        'txRun'
      ),
    prepare,
    transaction: async (innerFn) => innerFn(tx),
  };
  try {
    const result = await fn(tx);
    await transport.request('commitTx', { txId });
    return result;
  } catch (error: unknown) {
    await transport
      .request('rollbackTx', { txId })
      .catch((rollbackError: unknown) => {
        logger.warn('rollback after a failed transaction failed', {
          txId,
          error: rollbackError,
        });
      });
    throw error;
  }
}

async function finalizeStatement(
  transport: WebSqlTransport,
  stmtId: string,
  logger: Logger
): Promise<void> {
  try {
    await transport.request('finalize', { stmtId });
  } catch (error: unknown) {
    logger.warn('failed to finalize a prepared statement', {
      stmtId,
      error,
    });
  }
}

async function finalizePrepared(
  transport: WebSqlTransport,
  prepared: PreparedCache,
  logger: Logger
): Promise<void> {
  for (const [, prep] of prepared) {
    if (prep.stmtId !== null) {
      await finalizeStatement(transport, prep.stmtId, logger);
    }
  }
  prepared.clear();
}

type ConnectionGateArgs = {
  readonly transport: WebSqlTransport;
  readonly prepared: PreparedCache;
  readonly logger: Logger;
};

function createConnectionGate(args: ConnectionGateArgs) {
  const { transport, prepared, logger } = args;
  let connectPromise: Promise<void> | null = null;
  let disconnected = false;

  const ensureConnected = async () => {
    disconnected = false;
    if (connectPromise === null) {
      const attempt = transport
        .connect()
        .then(() => undefined)
        .finally(discardWarmSqliteWorker);
      connectPromise = attempt;
      attempt.catch(() => {
        if (connectPromise === attempt) connectPromise = null;
      });
    }
    await connectPromise;
  };

  const forgetConnection = async () => {
    await transport.disconnect();
    connectPromise = null;
  };

  const disconnect = async () => {
    if (disconnected) return;
    disconnected = true;
    await finalizePrepared(transport, prepared, logger);
    await forgetConnection();
  };

  return { ensureConnected, forgetConnection, disconnect };
}

type DatabaseFileOps = Pick<
  WebSqlClient,
  'resetDatabase' | 'exportBytes' | 'importBytes'
>;

function createDatabaseFileOps(
  transport: WebSqlTransport,
  gate: ReturnType<typeof createConnectionGate>
): DatabaseFileOps {
  const { ensureConnected } = gate;
  return {
    resetDatabase: async () => {
      await gate.forgetConnection();
      await ensureConnected();
      await transport.request('resetDatabase', {});
    },
    exportBytes: async () => {
      await ensureConnected();
      return parseBytes(await transport.request('exportBytes', {}));
    },
    importBytes: async (bytes: Uint8Array) => {
      await ensureConnected();
      await transport.request('importBytes', { bytes });
    },
  };
}

export function createWebSqlClient(
  dbName: string,
  options: WebSqlClientOptions
): WebSqlClient {
  const transport = pickTransport(dbName, options);
  const prepared: PreparedCache = new Map();
  const gate = createConnectionGate({
    transport,
    prepared,
    logger: options.logger,
  });
  const { ensureConnected } = gate;
  const nextPreparedKey = createRpcIdFactory('prep');

  const client: WebSqlClient = {
    dbName,
    isOwner: () => transport.isOwner(),
    onChanged: (listener) => transport.onChanged(listener),
    ...createDatabaseFileOps(transport, gate),
    connect: ensureConnected,
    disconnect: gate.disconnect,
    query: async <T extends Record<string, unknown>>(query: Sql<T>) => {
      await ensureConnected();
      return parseRows<T>(
        await transport.request('query', serializeSql(query)),
        'query'
      );
    },
    run: async (query: Sql<unknown>) => {
      await ensureConnected();
      return parseRunResult(
        await transport.request('run', serializeSql(query)),
        'run'
      );
    },
    prepare: <T extends Record<string, unknown>>(query: Sql<T>) =>
      buildPrepared({
        transport,
        ensureConnected,
        query,
        cache: prepared,
        key: nextPreparedKey(),
      }),
    transaction: async <T>(fn: (tx: SqlClient) => Promise<T>) => {
      await ensureConnected();
      return runTransaction(transport, client.prepare, fn, options.logger);
    },
  };

  attachLifecycle(client, transport, options.wipeChannel);
  return client;
}
