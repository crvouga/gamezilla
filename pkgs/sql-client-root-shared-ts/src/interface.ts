import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';
import type { PostgresDbScope } from './postgres-db-scope';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface PreparedStatement<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  query(params?: Value[]): Promise<T[]>;
  run(params?: Value[]): Promise<RunResult>;
}

export type SqlTransactionMode = 'read-only-snapshot';

export interface SqlClient {
  connect(): Promise<void>;

  disconnect(): Promise<void>;

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]>;

  run(query: Sql<unknown>): Promise<RunResult>;

  transaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode?: SqlTransactionMode
  ): Promise<T>;

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T>;
}

export type SqlTx = Pick<SqlClient, 'query' | 'run'>;

export interface PostgresSqlClient extends SqlClient {
  readonly dbScope: PostgresDbScope;
}

export function assertQuery<T extends Record<string, unknown>>(
  query: Sql<T>,
  sqlClient: SqlClient
): asserts query is Sql<T> {
  assert.notThrows(() => sqlClient.prepare(query), 'Invalid SQL query', {
    sql: query.sql,
  });
}
