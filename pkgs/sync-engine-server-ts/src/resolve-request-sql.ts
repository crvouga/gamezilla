import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Context } from 'hono';

export type SyncSqlVariables = {
  sqlClient: SqlClient;
};

export function resolveRequestSql(
  c: Context<{ Variables: SyncSqlVariables }>,
  getSql: () => SqlClient
): SqlClient {
  const fromContext = c.get('sqlClient') as SqlClient | undefined;
  if (fromContext !== undefined) return fromContext;
  return getSql();
}
