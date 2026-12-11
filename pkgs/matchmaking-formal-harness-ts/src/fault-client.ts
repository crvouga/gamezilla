import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { ClientWrap } from './client-wrap';

export type Fault =
  | { readonly kind: 'none' }
  | { readonly kind: 'fail'; readonly at: number }
  | { readonly kind: 'lose-connection'; readonly at: number }
  | { readonly kind: 'ambiguous-commit' };

export type FaultController = {
  arm(fault: Fault): void;
  readonly statements: readonly string[];
  readonly committed: boolean;
  readonly injected: boolean;
  disarm(): void;
};

export function createFaultController(): FaultController & {
  readonly before: (sql: string) => void;
  readonly afterCommit: () => void;
} {
  let fault: Fault = { kind: 'none' };
  let count = 0;
  const statements: string[] = [];
  const state = { committed: false, injected: false };
  return {
    arm(next) {
      fault = next;
      count = 0;
      statements.length = 0;
      state.committed = false;
      state.injected = false;
    },
    disarm() {
      fault = { kind: 'none' };
    },
    get statements() {
      return statements;
    },
    get committed() {
      return state.committed;
    },
    get injected() {
      return state.injected;
    },
    before(sql) {
      statements.push(sql);
      count += 1;
      if (
        (fault.kind === 'fail' || fault.kind === 'lose-connection') &&
        count === fault.at
      ) {
        state.injected = true;
        throw new Error(
          fault.kind === 'fail'
            ? `injected failure at statement ${String(count)}`
            : `connection terminated at statement ${String(count)}`
        );
      }
    },
    afterCommit() {
      state.committed = true;
      if (fault.kind === 'ambiguous-commit') {
        state.injected = true;
        throw new Error('connection lost after COMMIT was sent');
      }
    },
  };
}

type Hooks = ReturnType<typeof createFaultController>;

export function faultyClient(inner: SqlClient, hooks: Hooks): SqlClient {
  return {
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
      hooks.before(query.sql);
      return inner.query(query);
    },
    run(query: Sql<unknown>): Promise<RunResult> {
      hooks.before(query.sql);
      return inner.run(query);
    },
    prepare<T extends Record<string, unknown>>(
      query: Sql<T>
    ): PreparedStatement<T> {
      return inner.prepare(query);
    },
    async transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
      const result = await inner.transaction((tx) =>
        fn(faultyClient(tx, hooks))
      );
      hooks.afterCommit();
      return result;
    },
  };
}

export function faulty(hooks: Hooks): ClientWrap {
  return (inner) => faultyClient(inner, hooks);
}
