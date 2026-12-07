import { sanitizePostgresUrlForBunSql } from '@pkgs/sql-client-postgres-shared-ts/sanitize-url-for-bun-sql';
import { postgresRejectsStartupSearchPathOption } from '@pkgs/sql-client-postgres-shared-ts/session-schema';
import type {
  PostgresSqlClient,
  PreparedStatement,
  RunResult,
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SQL } from 'bun';
import { BunPostgresSqlClient, type BunSql } from './bun-postgres-client';

export class SqlClientImplBunPostgres implements PostgresSqlClient {
  private client: SqlClient;

  constructor(
    connection: string | URL | BunSql,
    readonly dbScope: PostgresDbScope
  ) {
    const sql =
      typeof connection === 'string' || connection instanceof URL
        ? new SQL(
            sanitizePostgresUrlForBunSql(connection),
            startupOptions(connection, dbScope)
          )
        : connection;
    const pinSearchPathEachQuery =
      dbScope.schema !== 'public' ||
      ((typeof connection === 'string' || connection instanceof URL) &&
        postgresRejectsStartupSearchPathOption(String(connection)));
    this.client = new BunPostgresSqlClient(sql, {
      pinSearchPathEachQuery,
      dbScope,
    });
  }

  static connect(
    connection: string | URL,
    dbScope: PostgresDbScope
  ): SqlClientImplBunPostgres {
    return new SqlClientImplBunPostgres(connection, dbScope);
  }

  async connect(): Promise<void> {
    await this.client.connect();
  }

  disconnect(): Promise<void> {
    return this.client.disconnect();
  }

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    return this.client.query(query);
  }

  run(query: Sql<unknown>): Promise<RunResult> {
    return this.client.run(query);
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    return this.client.prepare(query);
  }

  transaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    mode?: SqlTransactionMode
  ): Promise<T> {
    return this.client.transaction(fn, mode);
  }
}

function startupOptions(
  connection: string | URL,
  dbScope: PostgresDbScope
): { readonly connection?: Record<string, string> } {
  if (postgresRejectsStartupSearchPathOption(String(connection))) return {};
  return { connection: { search_path: dbScope.schema } };
}
