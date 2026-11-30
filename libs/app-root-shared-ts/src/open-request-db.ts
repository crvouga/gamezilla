import type { Pool } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

export type RequestDbPostgres = {
  readonly kind: 'postgres';
  readonly sqlClient: PostgresSqlClient;
  readonly pool: Pool;
};

export type RequestDbSqlite = {
  readonly kind: 'sqlite';
  readonly sqlClient: SqlClient;
  readonly sqlite?: unknown;
};

export type RequestDb = RequestDbPostgres | RequestDbSqlite;

export type OpenRequestDb = (
  connectionString: string,
  dbScope: PostgresDbScope
) => Promise<RequestDb>;
