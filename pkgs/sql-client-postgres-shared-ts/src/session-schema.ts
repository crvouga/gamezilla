import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

export interface PgQueryable {
  query<R extends Record<string, unknown> = Record<string, unknown>>(
    queryText: string
  ): Promise<{ rows: R[] }>;
}

export function postgresRejectsStartupSearchPathOption(
  connectionString: string
): boolean {
  try {
    const url = new URL(connectionString);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
      return false;
    }
    const host = url.hostname.toLowerCase();
    return host.includes('-pooler') || host.includes('.pooler.');
  } catch {
    return false;
  }
}

export function withPostgresSearchPathOption(
  connectionString: string,
  dbScope: PostgresDbScope
): string {
  if (postgresRejectsStartupSearchPathOption(connectionString)) {
    return connectionString;
  }
  try {
    const url = new URL(connectionString);
    url.searchParams.set('options', `-c search_path=${dbScope.schema}`);
    return url.toString();
  } catch {
    return connectionString;
  }
}

export async function setPgSessionSchema(
  queryable: PgQueryable,
  dbScope: PostgresDbScope
): Promise<void> {
  await queryable.query(`SET search_path TO ${quotePgIdent(dbScope.schema)}`);
}

export function sqlBundledWithSearchPath(
  dbScope: PostgresDbScope,
  sql: string
): string {
  return `SET search_path TO ${quotePgIdent(dbScope.schema)}; ${sql}`;
}

export async function assertPgSessionSchema(
  queryable: PgQueryable,
  dbScope: PostgresDbScope
): Promise<void> {
  const result = await queryable.query<{ current_schema: string | null }>(
    'SELECT current_schema() AS current_schema'
  );
  const current = result.rows[0]?.current_schema ?? null;
  if (current === dbScope.schema) {
    return;
  }
  if (dbScope.schema === 'public') {
    const paths = await queryable.query<{ includes_public: boolean }>(
      `SELECT 'public' = ANY (current_schemas(true)) AS includes_public`
    );
    assert.ok(
      paths.rows[0]?.includes_public === true,
      'Postgres session search_path must include public',
      { expected: dbScope.schema, current }
    );
    return;
  }
  assert.equals(
    current,
    dbScope.schema,
    'Postgres session search_path must resolve to the application schema',
    { expected: dbScope.schema, current }
  );
}

async function pinAndVerifyOnPooler(
  queryable: PgQueryable,
  dbScope: PostgresDbScope
): Promise<void> {
  await queryable.query('BEGIN');
  try {
    await queryable.query(
      `SET LOCAL search_path TO ${quotePgIdent(dbScope.schema)}`
    );
    await assertPgSessionSchema(queryable, dbScope);
    await queryable.query('COMMIT');
  } catch (error: unknown) {
    try {
      await queryable.query('ROLLBACK');
    } catch (rollbackError: unknown) {
      throw new AggregateError(
        [error, rollbackError],
        'Postgres search_path pin failed and transaction rollback also failed'
      );
    }
    throw error;
  }
}

export async function pinAndVerifyPgSessionSchema(
  queryable: PgQueryable,
  dbScope: PostgresDbScope,
  connectionString: string
): Promise<void> {
  if (postgresRejectsStartupSearchPathOption(connectionString)) {
    await pinAndVerifyOnPooler(queryable, dbScope);
    return;
  }
  await setPgSessionSchema(queryable, dbScope);
  await assertPgSessionSchema(queryable, dbScope);
}
