import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type {
  PreparedStatement,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { applySqliteSessionPragmas } from '@pkgs/sql-client-sqlite-root-shared-ts/connection-pragmas';
import type {
  ActiveTx,
  OwnerHandlerDeps,
} from '@pkgs/sql-client-sqlite-web-shared-ts/owner-handlers';
import { handleOwnerRequest } from '@pkgs/sql-client-sqlite-web-shared-ts/owner-handlers';
import type {
  DbChangedNotify,
  RpcRequest,
  RpcResponse,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  createRpcIdFactory,
  RPC_ERROR_TX_ABORTED,
  RPC_ERROR_TX_TIMEOUT,
  TX_IDLE_TIMEOUT_MS,
} from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import { sqlFromWire } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-wire';
import { createSqliteWorkerSqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import { openSqlOwnerWithRecovery } from './recover-in-process';
import { spawnSqliteWorker } from './spawn-sqlite-worker';

export type OwnerRuntime = {
  readonly dbName: string;
  open: () => Promise<void>;
  close: () => Promise<void>;
  release: () => void;
  getClient: () => SqlClient;
  handleRequest: (request: RpcRequest) => Promise<RpcResponse>;
  onChanged: (listener: (notify: DbChangedNotify) => void) => () => void;
  resetDatabase: () => Promise<void>;
  hasActiveTx: () => boolean;
};

export type CreateOwnerRuntimeArgs = {
  readonly dbName: string;
  readonly timers: Timers;
  readonly logger: Logger;
  readonly createOwner?: (args: { readonly dbName: string }) => SqlOwner;
  readonly migrate?: (client: SqlClient) => Promise<void>;
  readonly sqliteWorkerUrl?: string;
};

export type TransportOwnerRuntimeFactory = (args: {
  readonly dbName: string;
  readonly timers: Timers;
}) => OwnerRuntime;

function txError(code: string, message: string): Error {
  return Object.assign(new Error(message), {
    name: code === RPC_ERROR_TX_TIMEOUT ? 'TxTimeoutError' : 'TxAbortedError',
    code,
  });
}

function createAsyncMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const done = tail.then(fn, fn);
    tail = done.then(
      () => undefined,
      () => undefined
    );
    return done;
  };
}

function createBypassClient(owner: SqlClient): SqlClient {
  return owner;
}

type ExportAsyncPort = {
  readonly exportDatabaseBytesAsync: () => Promise<Uint8Array>;
};

type ExportSyncPort = {
  readonly exportDatabaseBytes: () => Uint8Array;
};

type ImportAsyncPort = {
  readonly importDatabaseBytesAsync: (bytes: Uint8Array) => Promise<void>;
};

type ImportSyncPort = {
  readonly importDatabaseBytes: (bytes: Uint8Array) => void;
};

function hasExportAsync(
  client: SqlClient
): client is SqlClient & ExportAsyncPort {
  return (
    'exportDatabaseBytesAsync' in client &&
    typeof client.exportDatabaseBytesAsync === 'function'
  );
}

function hasExportSync(
  client: SqlClient
): client is SqlClient & ExportSyncPort {
  return (
    'exportDatabaseBytes' in client &&
    typeof client.exportDatabaseBytes === 'function'
  );
}

function hasImportAsync(
  client: SqlClient
): client is SqlClient & ImportAsyncPort {
  return (
    'importDatabaseBytesAsync' in client &&
    typeof client.importDatabaseBytesAsync === 'function'
  );
}

function hasImportSync(
  client: SqlClient
): client is SqlClient & ImportSyncPort {
  return (
    'importDatabaseBytes' in client &&
    typeof client.importDatabaseBytes === 'function'
  );
}

function exportClientBytes(client: SqlClient): Promise<Uint8Array> {
  if (hasExportAsync(client)) return client.exportDatabaseBytesAsync();
  if (hasExportSync(client))
    return Promise.resolve(client.exportDatabaseBytes());
  throw new Error('exportBytes is not supported by this SqlOwner');
}

function importClientBytes(
  client: SqlClient,
  bytes: Uint8Array
): Promise<void> {
  if (hasImportAsync(client)) return client.importDatabaseBytesAsync(bytes);
  if (hasImportSync(client)) {
    client.importDatabaseBytes(bytes);
    return Promise.resolve();
  }
  throw new Error('importBytes is not supported by this SqlOwner');
}

class OwnerRuntimeImpl implements OwnerRuntime {
  readonly dbName: string;
  private readonly timers: Timers;
  private readonly logger: Logger;
  private readonly owner: SqlOwner;
  private readonly migrate: ((client: SqlClient) => Promise<void>) | undefined;
  private client: SqlClient | null = null;
  private openPromise: Promise<void> | null = null;
  private openController: AbortController | null = null;
  private readonly stmts = new Map<
    string,
    PreparedStatement<Record<string, unknown>>
  >();
  private readonly nextStmtId = createRpcIdFactory('stmt');
  private readonly nextTxId = createRpcIdFactory('tx');
  private readonly changeListeners = new Set<
    (notify: DbChangedNotify) => void
  >();
  private readonly runExclusive = createAsyncMutex();
  private activeTx: ActiveTx | null = null;
  private txGate: Promise<void> | null = null;

  constructor(args: CreateOwnerRuntimeArgs) {
    this.dbName = args.dbName;
    this.timers = args.timers;
    this.logger = args.logger;
    this.migrate = args.migrate;
    this.owner =
      args.createOwner?.({ dbName: args.dbName }) ??
      createSqliteWorkerSqlOwner({
        dbName: args.dbName,
        timers: args.timers,
        spawnWorker: (dbName) =>
          spawnSqliteWorker(dbName, args.sqliteWorkerUrl),
        logger: args.logger,
      });
  }

  private emitChanged(txId?: string, origin?: string): void {
    const notify: DbChangedNotify = {
      type: 'db-changed',
      dbName: this.dbName,
      ...(txId !== undefined ? { txId } : {}),
      ...(origin !== undefined ? { origin } : {}),
    };
    for (const listener of this.changeListeners) listener(notify);
  }

  private touchTxIdle(tx: ActiveTx): void {
    if (tx.idleTimerId !== null) this.timers.clearTimeout(tx.idleTimerId);
    tx.idleTimerId = this.timers.setTimeout(() => {
      void this.abortActiveTx(
        txError(
          RPC_ERROR_TX_TIMEOUT,
          `Transaction ${tx.txId} idle for ${TX_IDLE_TIMEOUT_MS}ms; rolled back`
        )
      );
    }, TX_IDLE_TIMEOUT_MS);
  }

  private async abortActiveTx(error: Error): Promise<void> {
    const tx = this.activeTx;
    if (tx === null) return;
    if (tx.idleTimerId !== null) {
      this.timers.clearTimeout(tx.idleTimerId);
      tx.idleTimerId = null;
    }
    this.activeTx = null;
    try {
      await tx.client.run(sqlFromWire({ sql: 'ROLLBACK', values: [] }));
    } catch (rollbackError: unknown) {
      this.logger.warn('rollback of aborted transaction failed', {
        dbName: this.dbName,
        txId: tx.txId,
        error: rollbackError,
      });
    }
    tx.rejectGate(error);
    this.txGate = null;
  }

  private async openOwnerClient(signal: AbortSignal): Promise<SqlClient> {
    return openSqlOwnerWithRecovery({
      dbName: this.dbName,
      owner: this.owner,
      timers: this.timers,
      logger: this.logger,
      signal,
      migrate: async (client) => {
        await applySqliteSessionPragmas(client);
        await this.migrate?.(client);
      },
    });
  }

  private async ensureOpen(): Promise<SqlClient> {
    if (this.client !== null) return this.client;
    if (this.openPromise === null) {
      const controller = new AbortController();
      this.openController = controller;
      this.openPromise = (async () => {
        try {
          const client = await this.openOwnerClient(controller.signal);
          controller.signal.throwIfAborted();
          this.client = client;
        } catch (error: unknown) {
          if (this.openController === controller) this.openPromise = null;
          throw error;
        }
      })();
    }
    await this.openPromise;
    if (this.client === null) {
      throw new Error(`Failed to open owner runtime for "${this.dbName}"`);
    }
    return this.client;
  }

  private deps(): OwnerHandlerDeps {
    return {
      timers: this.timers,
      runExclusive: this.runExclusive,
      ensureOpen: () => this.ensureOpen(),
      emitChanged: (txId, origin) => this.emitChanged(txId, origin),
      stmts: this.stmts,
      nextStmtId: this.nextStmtId,
      nextTxId: this.nextTxId,
      touchTxIdle: (tx) => this.touchTxIdle(tx),
      createBypassClient,
      resetDatabase: (origin) => this.resetDatabase(origin),
      exportBytes: () => this.exportBytes(),
      importBytes: (bytes) => this.importBytes(bytes),
      getActiveTx: () => this.activeTx,
      setActiveTx: (tx) => {
        this.activeTx = tx;
      },
      getTxGate: () => this.txGate,
      setTxGate: (gate) => {
        this.txGate = gate;
      },
    };
  }

  open(): Promise<void> {
    return this.ensureOpen().then(() => undefined);
  }

  async close(): Promise<void> {
    this.openController?.abort(new Error('SQLite owner closed'));
    this.openController = null;
    if (this.activeTx !== null) {
      await this.abortActiveTx(
        txError(RPC_ERROR_TX_ABORTED, 'Transaction aborted: owner closing')
      );
    }
    this.stmts.clear();
    this.client = null;
    this.openPromise = null;
    await this.owner.close();
  }

  release(): void {
    this.openController?.abort(new Error('SQLite owner released'));
    this.openController = null;
    const tx = this.activeTx;
    if (tx !== null) {
      if (tx.idleTimerId !== null) this.timers.clearTimeout(tx.idleTimerId);
      this.activeTx = null;
      this.txGate = null;
      tx.rejectGate(
        txError(RPC_ERROR_TX_ABORTED, 'Transaction aborted: owner released')
      );
    }
    this.stmts.clear();
    this.client = null;
    this.openPromise = null;
    this.owner.release();
  }

  getClient(): SqlClient {
    if (this.client === null) {
      throw new Error(`Owner runtime for "${this.dbName}" is not open`);
    }
    return this.client;
  }

  handleRequest(request: RpcRequest): Promise<RpcResponse> {
    return handleOwnerRequest(this.deps(), request);
  }

  onChanged(listener: (notify: DbChangedNotify) => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  async resetDatabase(origin?: string): Promise<void> {
    if (this.activeTx !== null) {
      await this.abortActiveTx(
        txError(RPC_ERROR_TX_ABORTED, 'Transaction aborted by resetDatabase')
      );
    }
    this.stmts.clear();
    this.client = null;
    this.openPromise = null;
    await this.runExclusive(async () => {
      await this.owner.close();
      await this.owner.resetStore();
      await this.ensureOpen();
      this.emitChanged(undefined, origin);
    });
  }

  async exportBytes(): Promise<Uint8Array> {
    const client = await this.ensureOpen();
    return exportClientBytes(client);
  }

  async importBytes(bytes: Uint8Array): Promise<void> {
    if (this.activeTx !== null) {
      await this.abortActiveTx(
        txError(RPC_ERROR_TX_ABORTED, 'Transaction aborted by importBytes')
      );
    }
    this.stmts.clear();
    const client = await this.ensureOpen();
    await importClientBytes(client, bytes);
    await applySqliteSessionPragmas(client);
    await this.migrate?.(client);
  }

  hasActiveTx(): boolean {
    return this.activeTx !== null;
  }
}

export function createOwnerRuntime(args: CreateOwnerRuntimeArgs): OwnerRuntime {
  return new OwnerRuntimeImpl(args);
}
