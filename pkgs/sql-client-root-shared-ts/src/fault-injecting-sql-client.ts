import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { PreparedStatement, SqlClient } from './interface';

export type FaultInjectingSqlClient = {
  readonly client: SqlClient & {
    resetDatabase: () => Promise<void>;
    onChanged: (listener: () => void) => () => void;
  };
  readonly breakWith: (make: () => Error) => void;
  readonly failNextCallWith: (error: Error) => void;
  readonly hang: () => void;
  readonly notifyChanged: () => void;
  readonly calls: () => number;
  readonly disconnects: () => number;
  readonly resets: () => number;
};

type Mode =
  | { readonly kind: 'healthy' }
  | { readonly kind: 'broken'; readonly make: () => Error }
  | { readonly kind: 'hung' };

type FaultState = {
  mode: Mode;
  failNext: Error | null;
  calls: number;
  disconnects: number;
  resets: number;
  readonly listeners: Set<() => void>;
};

type Gate = <T>(run: () => Promise<T>) => Promise<T>;

function createGate(state: FaultState): Gate {
  return <T>(run: () => Promise<T>): Promise<T> => {
    state.calls += 1;
    if (state.failNext !== null) {
      const error = state.failNext;
      state.failNext = null;
      return Promise.reject(error);
    }
    if (state.mode.kind === 'broken') return Promise.reject(state.mode.make());
    if (state.mode.kind === 'hung') return new Promise<T>(() => undefined);
    return run();
  };
}

function wrapPrepared<T extends Record<string, unknown>>(
  gate: Gate,
  statement: PreparedStatement<T>
): PreparedStatement<T> {
  return {
    query: (params) => gate(() => statement.query(params)),
    run: (params) => gate(() => statement.run(params)),
  };
}

function wrapTx(gate: Gate, tx: SqlClient): SqlClient {
  const wrapped: SqlClient = {
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    query: (query) => gate(() => tx.query(query)),
    run: (query) => gate(() => tx.run(query)),
    prepare: (query) => wrapPrepared(gate, tx.prepare(query)),
    transaction: (body) => body(wrapped),
  };
  return wrapped;
}

function createFaultClient(
  inner: SqlClient,
  state: FaultState,
  gate: Gate
): FaultInjectingSqlClient['client'] {
  return {
    connect: () => gate(() => inner.connect()),
    disconnect: () => {
      state.disconnects += 1;
      return inner.disconnect();
    },
    query: <T extends Record<string, unknown>>(query: Sql<T>) =>
      gate(() => inner.query(query)),
    run: (query) => gate(() => inner.run(query)),
    prepare: (query) => wrapPrepared(gate, inner.prepare(query)),
    transaction: (body) =>
      gate(() => inner.transaction((tx) => body(wrapTx(gate, tx)))),
    resetDatabase: () => {
      state.resets += 1;
      return gate(() => Promise.resolve());
    },
    onChanged: (listener) => {
      state.listeners.add(listener);
      return () => state.listeners.delete(listener);
    },
  };
}

export function createFaultInjectingSqlClient(
  inner: SqlClient
): FaultInjectingSqlClient {
  const state: FaultState = {
    mode: { kind: 'healthy' },
    failNext: null,
    calls: 0,
    disconnects: 0,
    resets: 0,
    listeners: new Set<() => void>(),
  };
  const gate = createGate(state);
  return {
    client: createFaultClient(inner, state, gate),
    breakWith: (make) => {
      state.mode = { kind: 'broken', make };
    },
    failNextCallWith: (error) => {
      state.failNext = error;
    },
    hang: () => {
      state.mode = { kind: 'hung' };
    },
    notifyChanged: () => {
      for (const listener of state.listeners) listener();
    },
    calls: () => state.calls,
    disconnects: () => state.disconnects,
    resets: () => state.resets,
  };
}
