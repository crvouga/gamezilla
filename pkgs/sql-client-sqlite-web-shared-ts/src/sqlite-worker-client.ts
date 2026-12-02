import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { createSerializedSqliteClient } from '@pkgs/sql-client-sqlite-root-shared-ts/serialized-sqlite-client';
import { createTransactionChain } from '@pkgs/sql-client-sqlite-root-shared-ts/transaction-chain';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import type {
  SqliteWorkerOp,
  SqliteWorkerOps,
  SqliteWorkerPort,
} from './protocol';
import { isSqliteWorkerResponse, sqliteWorkerRequest } from './protocol';
import { parseRowList } from './row-list';
import type { SqlWire } from './rpc';
import { createRpcIdFactory, rehydrateError, serializeSql } from './rpc';

export type SqliteWorkerRpc = {
  request: <O extends SqliteWorkerOp>(
    op: O,
    args: SqliteWorkerOps[O]['args']
  ) => Promise<SqliteWorkerOps[O]['result']>;
  abortAll: (reason: Error) => void;
};

type Pending = {
  // Method syntax keeps this parameter bivariant: each entry is created with the
  // result type of the op it answers, and the worker port cannot carry that type.
  resolve(value: unknown): void;
  readonly reject: (error: Error) => void;
};

export function createSqliteWorkerRpc(port: SqliteWorkerPort): SqliteWorkerRpc {
  const pending = new Map<string, Pending>();
  const nextId = createRpcIdFactory('sqlw');

  port.onmessage = (event) => {
    const data = event.data;
    if (!isSqliteWorkerResponse(data)) return;
    const entry = pending.get(data.id);
    if (entry === undefined) return;
    pending.delete(data.id);
    if (data.ok) {
      entry.resolve(data.result);
    } else {
      entry.reject(rehydrateError(data.error));
    }
  };

  return {
    request: (op, args) =>
      new Promise((resolve, reject) => {
        const id = nextId();
        pending.set(id, { resolve, reject });
        port.postMessage(sqliteWorkerRequest(id, op, args));
      }),
    abortAll: (reason) => {
      for (const [, entry] of pending) entry.reject(reason);
      pending.clear();
    },
  };
}

export type SqliteWorkerSqlClient = SqlClient & {
  exportDatabaseBytesAsync: () => Promise<Uint8Array>;
  importDatabaseBytesAsync: (bytes: Uint8Array) => Promise<void>;
};

function toRunResult(result: RunResult): RunResult {
  return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
}

// A failed ROLLBACK leaves the worker's transaction state unknown. The caller
// still gets the original failure, with the rollback failure attached as its cause.
function attachRollbackFailure(
  error: unknown,
  rollbackError: unknown
): unknown {
  if (error instanceof Error && error.cause === undefined) {
    return Object.assign(error, { cause: rollbackError });
  }
  return error;
}

async function rollbackAfterFailure(
  rpc: SqliteWorkerRpc,
  error: unknown
): Promise<unknown> {
  try {
    await rpc.request('run', { sql: 'ROLLBACK', values: [] });
    return error;
  } catch (rollbackError: unknown) {
    return attachRollbackFailure(error, rollbackError);
  }
}

async function requestRows<T extends Record<string, unknown>>(
  rpc: SqliteWorkerRpc,
  wire: SqlWire
): Promise<T[]> {
  return parseRowList<T>(await rpc.request('query', wire));
}

export function createSqliteWorkerSqlClient(args: {
  readonly rpc: SqliteWorkerRpc;
  readonly onDisconnect: () => Promise<void>;
}): SqliteWorkerSqlClient {
  const { rpc } = args;
  const client: SqliteWorkerSqlClient = {
    connect: () => Promise.resolve(),
    disconnect: () => args.onDisconnect(),
    query: <T extends Record<string, unknown>>(query: Sql<T>) =>
      requestRows<T>(rpc, serializeSql(query)),
    run: async (query: Sql<unknown>) =>
      toRunResult(await rpc.request('run', serializeSql(query))),
    prepare: <T extends Record<string, unknown>>(
      query: Sql<T>
    ): PreparedStatement<T> => ({
      query: (params?: Value[]) =>
        requestRows<T>(rpc, {
          sql: query.sql,
          values: params ?? query.values,
        }),
      run: async (params?: Value[]) =>
        toRunResult(
          await rpc.request('run', {
            sql: query.sql,
            values: params ?? query.values,
          })
        ),
    }),
    transaction: async <T>(fn: (tx: SqlClient) => Promise<T>) => {
      await rpc.request('run', { sql: 'BEGIN', values: [] });
      try {
        const result = await fn(client);
        await rpc.request('run', { sql: 'COMMIT', values: [] });
        return result;
      } catch (error: unknown) {
        throw await rollbackAfterFailure(rpc, error);
      }
    },
    exportDatabaseBytesAsync: () => rpc.request('exportBytes', {}),
    importDatabaseBytesAsync: async (bytes) => {
      await rpc.request('importBytes', { bytes });
    },
  };
  const enqueue = createTransactionChain();
  return {
    ...createSerializedSqliteClient(client, enqueue),
    exportDatabaseBytesAsync: () =>
      enqueue(() => client.exportDatabaseBytesAsync()),
    importDatabaseBytesAsync: (bytes) =>
      enqueue(() => client.importDatabaseBytesAsync(bytes)),
  };
}
