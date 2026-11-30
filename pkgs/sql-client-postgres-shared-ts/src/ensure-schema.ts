import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { assertPgSessionSchema } from './session-schema';

export async function ensurePostgresSchema(
  sqlClient: SqlClient,
  dbScope: PostgresDbScope
): Promise<void> {
  if (dbScope.schema === 'public') {
    await sqlClient.run(raw('CREATE SCHEMA IF NOT EXISTS public'));
    return;
  }
  await sqlClient.run(
    raw(`CREATE SCHEMA IF NOT EXISTS ${quotePgIdent(dbScope.schema)}`)
  );
  await assertPgSessionSchema(toPgQueryable(sqlClient), dbScope);
}

function toPgQueryable(sqlClient: SqlClient): {
  query<R extends Record<string, unknown>>(
    queryText: string
  ): Promise<{ rows: R[] }>;
} {
  return {
    query: async <R extends Record<string, unknown>>(queryText: string) => ({
      rows: await sqlClient.query(raw<R>(queryText)),
    }),
  };
}
