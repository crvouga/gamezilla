import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

function sqlValue(value: unknown): string | number | null {
  if (value === null || typeof value === 'string' || typeof value === 'number')
    return value;
  throw new TypeError('row fixture values must be strings, numbers or null');
}

async function loadTable(
  db: SqlClient,
  table: string,
  rows: readonly QueryRow[]
): Promise<void> {
  const first = rows[0];
  if (first === undefined) return;
  const columns = Object.keys(first).map((column) => ident(column));
  await db.run(sql`CREATE TABLE ${ident(table)} (${join(columns, ', ')})`);
  for (const row of rows) {
    const values = Object.keys(first).map((column) => sqlValue(row[column]));
    await db.run(
      sql`INSERT INTO ${ident(table)} (${join(columns, ', ')}) VALUES (${join(values, ', ')})`
    );
  }
}

/** An in-memory SQL database holding each named table with the given rows. */
export async function rowDatabase(
  tables: Readonly<Record<string, readonly QueryRow[]>>
): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open({ seed: 1 });
  await db.connect();
  for (const [table, rows] of Object.entries(tables)) {
    await loadTable(db, table, rows);
  }
  return db;
}
