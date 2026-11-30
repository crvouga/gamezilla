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

export interface SqlClient {
  connect(): Promise<void>;

  disconnect(): Promise<void>;

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]>;

  run(query: Sql<unknown>): Promise<RunResult>;

  transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T>;

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T>;
}

export type SqlTx = Pick<SqlClient, 'query' | 'run'>;

export interface PostgresSqlClient extends SqlClient {
  readonly dbScope: PostgresDbScope;
}

export function assertQuery(
  query: Sql<unknown>,
  sqlClient: SqlClient
): asserts query is Sql<unknown> {
  assert.notThrows(
    () => sqlClient.prepare(query as Sql<Record<string, unknown>>),
    'Invalid SQL query',
    {
      sql: query.sql,
    }
  );
}
