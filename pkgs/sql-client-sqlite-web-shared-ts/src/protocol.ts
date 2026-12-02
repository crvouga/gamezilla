import type { RunResult } from '@pkgs/sql-client-root-shared-ts/interface';
import type { SerializedError, SqlWire } from './rpc';

export type SqliteWorkerOp = keyof SqliteWorkerOps;

export type SqliteWorkerOps = {
  readonly open: {
    readonly args: { readonly dbName: string };
    readonly result: SqliteWorkerOpenResult;
  };
  readonly query: {
    readonly args: SqlWire;
    readonly result: Record<string, unknown>[];
  };
  readonly run: {
    readonly args: SqlWire;
    readonly result: RunResult;
  };
  readonly exportBytes: {
    readonly args: Record<string, never>;
    readonly result: Uint8Array;
  };
  readonly importBytes: {
    readonly args: { readonly bytes: Uint8Array };
    readonly result: null;
  };
  readonly close: {
    readonly args: Record<string, never>;
    readonly result: null;
  };
  readonly resetStore: {
    readonly args: { readonly dbName: string };
    readonly result: null;
  };
};

export type SqliteWorkerOpenResult = {
  readonly persistent: boolean;
  readonly vfs: string;
};

// Correlates each op with its own args, so a request narrows to exactly one op.
export type SqliteWorkerRequest<O extends SqliteWorkerOp = SqliteWorkerOp> = {
  readonly [K in O]: {
    readonly id: string;
    readonly op: K;
    readonly args: SqliteWorkerOps[K]['args'];
  };
}[O];

export function sqliteWorkerRequest<O extends SqliteWorkerOp>(
  id: string,
  op: O,
  args: SqliteWorkerOps[O]['args']
): SqliteWorkerRequest<O> {
  return { id, op, args };
}

export type SqliteWorkerResponse<O extends SqliteWorkerOp = SqliteWorkerOp> =
  | {
      readonly id: string;
      readonly ok: true;
      readonly result: SqliteWorkerOps[O]['result'];
    }
  | {
      readonly id: string;
      readonly ok: false;
      readonly error: SerializedError;
    };

export type SqliteWorkerPort = {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent) => void) | null;
};

export function isSqliteWorkerRequest(
  value: unknown
): value is SqliteWorkerRequest {
  if (value === null || typeof value !== 'object') return false;
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'op' in value &&
    typeof value.op === 'string' &&
    'args' in value &&
    value.args !== null &&
    typeof value.args === 'object'
  );
}

export function isSqliteWorkerResponse(
  value: unknown
): value is SqliteWorkerResponse {
  if (value === null || typeof value !== 'object') return false;
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'ok' in value &&
    typeof value.ok === 'boolean'
  );
}
