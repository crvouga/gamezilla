import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';

import { isPostgresSqlClient } from './sql-dialect';

export type SchemaRow = {
  readonly name: string;
  readonly type: string;
};

export async function listProductHarnessTables(
  sqlClient: SqlClient
): Promise<readonly SchemaRow[]> {
  if (isPostgresSqlClient(sqlClient)) {
    return sqlClient.query<SchemaRow>(sql`
      SELECT
        CASE table_type
          WHEN 'BASE TABLE' THEN 'table'
          ELSE 'view'
        END AS type,
        table_name AS name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type IN ('BASE TABLE', 'VIEW')
      ORDER BY
        CASE table_type WHEN 'BASE TABLE' THEN 0 ELSE 1 END,
        table_name
    `);
  }
  return sqlClient.query<SchemaRow>(sql`
    SELECT type, name FROM sqlite_master
    WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
    ORDER BY
      CASE type WHEN 'table' THEN 0 ELSE 1 END,
      name
  `);
}

export async function loadColumnNames(
  sqlClient: SqlClient,
  tableName: string
): Promise<readonly string[]> {
  try {
    if (isPostgresSqlClient(sqlClient)) {
      const info = await sqlClient.query<{ name: string }>(sql`
        SELECT column_name AS name
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ${tableName}
        ORDER BY ordinal_position
      `);
      return info.map((r) => r.name);
    }
    const info = await sqlClient.query<{ name: string }>(
      sql`PRAGMA table_info(${ident(tableName)})`
    );
    return info.map((r) => r.name);
  } catch {
    return [];
  }
}

export type ColumnNamesByTableResult = {
  readonly columns: Readonly<Record<string, readonly string[]>>;
  readonly failure: string | null;
};

export async function loadColumnNamesByTable(
  sqlClient: SqlClient,
  tableNames: readonly string[]
): Promise<ColumnNamesByTableResult> {
  const columns: Record<string, string[]> = {};
  for (const name of tableNames) columns[name] = [];
  if (!isPostgresSqlClient(sqlClient)) {
    for (const name of tableNames)
      columns[name] = [...(await loadColumnNames(sqlClient, name))];
    return { columns, failure: null };
  }
  try {
    const rows = await sqlClient.query<{ tbl: string; name: string }>(sql`
      SELECT table_name AS tbl, column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `);
    for (const row of rows) columns[row.tbl]?.push(row.name);
    return { columns, failure: null };
  } catch (err) {
    return {
      columns,
      failure: err instanceof Error ? err.message : String(err),
    };
  }
}

export function formatProductHarnessDbCell(value: unknown): string {
  if (value == null) return 'NULL';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
