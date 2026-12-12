import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import { uniqueTables } from './world';

export async function storedRows(
  db: SqlClient,
  tables: readonly TableDef[]
): Promise<string> {
  const out: Record<string, unknown> = {};
  const entries = await mapSqlPerTable(uniqueTables(tables), async ({ name }) => {
    const rows = await db.query(
      sql<Record<string, unknown>>`SELECT * FROM ${ident(name)} ORDER BY id`
    );
    return [name, rows] as const;
  });
  for (const [name, rows] of entries) out[name] = rows;
  return JSON.stringify(out);
}
