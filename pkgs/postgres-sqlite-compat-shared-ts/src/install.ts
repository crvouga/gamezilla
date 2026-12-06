import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import { SQLITE_JSON_INSTALL_STATEMENTS } from './json-functions-sql';

export type PostgresSqliteCompatSqlClient = {
  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]>;
  run(query: Sql<unknown>): Promise<unknown>;
  readonly dbScope?: unknown;
};

export type InstallPostgresSqliteCompatOptions = {
  readonly sqlClient: PostgresSqliteCompatSqlClient;
};

export async function isPostgresSqlClient(
  sqlClient: PostgresSqliteCompatSqlClient
): Promise<boolean> {
  if (sqlClient.dbScope !== undefined) return true;
  try {
    await sqlClient.query(sql<{ v: string }>`SELECT sqlite_version() AS v`);
    return false;
  } catch {
    return true;
  }
}

export async function installPostgresSqliteCompat(
  opts: InstallPostgresSqliteCompatOptions
): Promise<void> {
  assert.defined(opts, 'installPostgresSqliteCompat: options required');
  assert.defined(
    opts.sqlClient,
    'installPostgresSqliteCompat: sqlClient required'
  );
  if (!(await isPostgresSqlClient(opts.sqlClient))) {
    return;
  }
  await mapSqlPerTable(SQLITE_JSON_INSTALL_STATEMENTS, (statement) =>
    opts.sqlClient.run(unsafe(statement))
  );
}
