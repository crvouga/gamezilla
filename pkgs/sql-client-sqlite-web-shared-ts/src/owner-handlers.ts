import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Value } from '@pkgs/sql-root-shared-ts/sql';
import type { OwnerLane, RunExclusive } from './owner-queue';
import type { RpcRequest, RpcResponse, SqlWire } from './rpc';
import { RPC_ERROR_TX_ABORTED, serializeError, withErrorCode } from './rpc';
import { sqlFromWire } from './sql-wire';

type StmtPayload = {
  readonly stmtId: string;
  readonly params: readonly Value[];
};

function hasField<K extends string>(
  value: unknown,
  key: K
): value is Record<K, unknown> {
  return typeof value === 'object' && value !== null && key in value;
}

function isSqlWire(value: unknown): value is SqlWire {
  return (
    hasField(value, 'sql') &&
    typeof value.sql === 'string' &&
    hasField(value, 'values') &&
    Array.isArray(value.values)
  );
}

function isStmtPayload(value: unknown): value is StmtPayload {
  return (
    hasField(value, 'stmtId') &&
    typeof value.stmtId === 'string' &&
    hasField(value, 'params') &&
    Array.isArray(value.params)
  );
}

function isStmtIdPayload(value: unknown): value is { readonly stmtId: string } {
  return hasField(value, 'stmtId') && typeof value.stmtId === 'string';
}

function isTxIdPayload(value: unknown): value is { readonly txId: string } {
  return hasField(value, 'txId') && typeof value.txId === 'string';
}

function isTxSqlPayload(
  value: unknown
): value is { readonly txId: string; readonly sql: SqlWire } {
  return isTxIdPayload(value) && hasField(value, 'sql') && isSqlWire(value.sql);
}

function isBytesPayload(
  value: unknown
): value is { readonly bytes: Uint8Array } {
  return hasField(value, 'bytes') && value.bytes instanceof Uint8Array;
}

function laneOf(sql: SqlWire): OwnerLane | undefined {
  return /^\s*SELECT\b/i.test(sql.sql) ? 'read' : undefined;
}

function requestOrigin(request: RpcRequest): string | undefined {
  return request.origin ?? request.from;
}

function checkedPayload<T>(
  request: RpcRequest,
  guard: (value: unknown) => value is T
): T {
  if (guard(request.payload)) return request.payload;
  throw new Error(`Malformed ${request.op} payload`);
}

export type ActiveTx = {
  readonly txId: string;
  readonly client: SqlClient;
  readonly origin?: string;
  idleTimerId: unknown | null;
  resolveGate: () => void;
  rejectGate: (error: unknown) => void;
};

export type OwnerHandlerDeps = {
  readonly timers: Timers;
  readonly runExclusive: RunExclusive;
  readonly ensureOpen: () => Promise<
    SqlClient & { prepare: SqlClient['prepare'] }
  >;
  readonly emitChanged: (txId?: string, origin?: string) => void;
  readonly stmts: Map<string, PreparedStatement<Record<string, unknown>>>;
  readonly nextStmtId: () => string;
  readonly nextTxId: () => string;
  readonly touchTxIdle: (tx: ActiveTx) => void;
  readonly createBypassClient: (owner: SqlClient) => SqlClient;
  readonly resetDatabase: (origin?: string) => Promise<void>;
  readonly exportBytes: () => Promise<Uint8Array>;
  readonly importBytes: (bytes: Uint8Array) => Promise<void>;
  getActiveTx: () => ActiveTx | null;
  setActiveTx: (tx: ActiveTx | null) => void;
  getTxGate: () => Promise<void> | null;
  setTxGate: (gate: Promise<void> | null) => void;
};

async function runSql(
  deps: OwnerHandlerDeps,
  sql: SqlWire,
  txClient?: SqlClient
): Promise<RunResult> {
  const c = txClient ?? (await deps.ensureOpen());
  return c.run(sqlFromWire(sql));
}

async function querySql<T extends Record<string, unknown>>(
  deps: OwnerHandlerDeps,
  sql: SqlWire,
  txClient?: SqlClient
): Promise<T[]> {
  const c = txClient ?? (await deps.ensureOpen());
  return c.query(sqlFromWire<T>(sql));
}

function requireTx(deps: OwnerHandlerDeps, txId: string): ActiveTx {
  const activeTx = deps.getActiveTx();
  if (activeTx === null || activeTx.txId !== txId) {
    const error = new Error(`Transaction ${txId} is not active`);
    error.name = 'TxAbortedError';
    throw withErrorCode(error, RPC_ERROR_TX_ABORTED);
  }
  deps.touchTxIdle(activeTx);
  return activeTx;
}

function lookupStmt(
  deps: OwnerHandlerDeps,
  stmtId: string
): PreparedStatement<Record<string, unknown>> {
  const stmt = deps.stmts.get(stmtId);
  if (stmt === undefined) {
    throw new Error(`Unknown statement ${stmtId}`);
  }
  return stmt;
}

async function handleBeginTx(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  let txId = '';
  await new Promise<void>((resolveBegin, rejectBegin) => {
    void deps
      .runExclusive(async () => {
        try {
          const c = await deps.ensureOpen();
          const id = deps.nextTxId();
          const gate = Promise.withResolvers<void>();
          deps.setTxGate(gate.promise);
          await c.run(sqlFromWire({ sql: 'BEGIN', values: [] }));
          const origin = requestOrigin(request);
          const activeTx: ActiveTx = {
            txId: id,
            client: deps.createBypassClient(c),
            ...(origin !== undefined ? { origin } : {}),
            idleTimerId: null,
            resolveGate: gate.resolve,
            rejectGate: gate.reject,
          };
          deps.setActiveTx(activeTx);
          deps.touchTxIdle(activeTx);
          txId = id;
          resolveBegin();
          await deps.getTxGate();
        } catch (error: unknown) {
          rejectBegin(error);
          throw error;
        }
      }, 'transaction')
      .catch(rejectBegin);
  });
  return { id: request.id, ok: true, result: { txId } };
}

async function handleQuery(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const sql = checkedPayload(request, isSqlWire);
  const rows = await deps.runExclusive(() => querySql(deps, sql), laneOf(sql));
  return { id: request.id, ok: true, result: rows };
}

async function handleRun(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const result = await deps.runExclusive(async () => {
    const out = await runSql(deps, checkedPayload(request, isSqlWire));
    deps.emitChanged(undefined, requestOrigin(request));
    return out;
  });
  return { id: request.id, ok: true, result };
}

async function handlePrepare(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const stmtId = await deps.runExclusive(async () => {
    const c = await deps.ensureOpen();
    const stmt = c.prepare(sqlFromWire(checkedPayload(request, isSqlWire)));
    const id = deps.nextStmtId();
    deps.stmts.set(id, stmt);
    return id;
  });
  return { id: request.id, ok: true, result: { stmtId } };
}

async function handleStmtQuery(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const payload = checkedPayload(request, isStmtPayload);
  const rows = await deps.runExclusive(async () => {
    const stmt = lookupStmt(deps, payload.stmtId);
    return stmt.query([...payload.params]);
  });
  return { id: request.id, ok: true, result: rows };
}

async function handleStmtRun(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const payload = checkedPayload(request, isStmtPayload);
  const result = await deps.runExclusive(async () => {
    const stmt = lookupStmt(deps, payload.stmtId);
    const out = await stmt.run([...payload.params]);
    deps.emitChanged(undefined, requestOrigin(request));
    return out;
  });
  return { id: request.id, ok: true, result };
}

async function handleTxQuery(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const payload = checkedPayload(request, isTxSqlPayload);
  const rows = await querySql(
    deps,
    payload.sql,
    requireTx(deps, payload.txId).client
  );
  return { id: request.id, ok: true, result: rows };
}

async function handleTxRun(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const payload = checkedPayload(request, isTxSqlPayload);
  const result = await runSql(
    deps,
    payload.sql,
    requireTx(deps, payload.txId).client
  );
  return { id: request.id, ok: true, result };
}

export async function handleOwnerRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  try {
    return await dispatchOwnerRequest(deps, request);
  } catch (error: unknown) {
    return {
      id: request.id,
      ok: false,
      error: serializeError(error),
    };
  }
}

async function dispatchOwnerRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  switch (request.op) {
    case 'query':
    case 'run':
    case 'prepare':
    case 'stmtQuery':
    case 'stmtRun':
    case 'finalize':
      return dispatchStatementRequest(deps, request);
    default:
      return dispatchNonStatementRequest(deps, request);
  }
}

async function dispatchNonStatementRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  switch (request.op) {
    case 'beginTx':
    case 'txQuery':
    case 'txRun':
    case 'commitTx':
    case 'rollbackTx':
      return dispatchTxRequest(deps, request);
    default:
      return dispatchDatabaseRequest(deps, request);
  }
}

async function dispatchStatementRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  switch (request.op) {
    case 'query':
      return handleQuery(deps, request);
    case 'run':
      return handleRun(deps, request);
    case 'prepare':
      return handlePrepare(deps, request);
    case 'stmtQuery':
      return handleStmtQuery(deps, request);
    case 'stmtRun':
      return handleStmtRun(deps, request);
    case 'finalize':
      deps.stmts.delete(checkedPayload(request, isStmtIdPayload).stmtId);
      return { id: request.id, ok: true, result: null };
    default:
      throw new Error(`Unsupported op ${request.op}`);
  }
}

async function dispatchTxRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  switch (request.op) {
    case 'beginTx':
      return handleBeginTx(deps, request);
    case 'txQuery':
      return handleTxQuery(deps, request);
    case 'txRun':
      return handleTxRun(deps, request);
    case 'commitTx':
      return finishTx(deps, request, 'COMMIT', true);
    case 'rollbackTx':
      return finishTx(deps, request, 'ROLLBACK', false);
    default:
      throw new Error(`Unsupported op ${request.op}`);
  }
}

async function dispatchDatabaseRequest(
  deps: OwnerHandlerDeps,
  request: RpcRequest
): Promise<RpcResponse> {
  const op: string = request.op;
  switch (request.op) {
    case 'resetDatabase':
      await deps.resetDatabase(requestOrigin(request));
      return { id: request.id, ok: true, result: null };
    case 'exportBytes': {
      const bytes = await deps.runExclusive(() => deps.exportBytes());
      return { id: request.id, ok: true, result: bytes };
    }
    case 'importBytes': {
      const { bytes } = checkedPayload(request, isBytesPayload);
      await deps.runExclusive(() => deps.importBytes(bytes));
      deps.emitChanged(undefined, requestOrigin(request));
      return { id: request.id, ok: true, result: null };
    }
    case 'becomeOwner':
    case 'releaseOwner':
    case 'connect':
    case 'disconnect':
    case 'heartbeat':
      return { id: request.id, ok: true, result: null };
    default:
      throw new Error(`Unsupported op ${op}`);
  }
}

async function finishTx(
  deps: OwnerHandlerDeps,
  request: RpcRequest,
  sql: 'COMMIT' | 'ROLLBACK',
  emit: boolean
): Promise<RpcResponse> {
  const { txId } = checkedPayload(request, isTxIdPayload);
  const tx = requireTx(deps, txId);
  if (tx.idleTimerId !== null) {
    deps.timers.clearTimeout(tx.idleTimerId);
  }
  try {
    await tx.client.run(sqlFromWire({ sql, values: [] }));
  } finally {
    deps.setActiveTx(null);
    tx.resolveGate();
    deps.setTxGate(null);
  }
  if (emit) deps.emitChanged(txId, requestOrigin(request) ?? tx.origin);
  return { id: request.id, ok: true, result: null };
}
