import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { assertSqlIdentifier } from '@pkgs/sql-root-shared-ts/assert-sql-identifier';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';

import type { SqlCliCommand, SqlCliResult } from './types';

type TableRow = { table_name: string };

const LIST_TABLE_NAMES_SQL = raw<TableRow>(`
SELECT name AS table_name
FROM sqlite_master
WHERE type = 'table'
  AND name NOT LIKE 'sqlite_%'
ORDER BY name
`);

async function querySummary(client: SqlClient): Promise<SqlCliResult> {
  const tables = await client.query(LIST_TABLE_NAMES_SQL);

  if (tables.length === 0) {
    return { kind: 'message', message: 'No tables found' };
  }

  const rows = await mapSqlPerTable(tables, async (table) => {
    assertSqlIdentifier(table.table_name, 'Invalid table name', {
      tableName: table.table_name,
    });
    const countRows = await client.query(
      raw<{ row_count: number | string }>(
        `SELECT COUNT(*) AS row_count FROM "${table.table_name}"`
      )
    );
    const rowCount = countRows[0]?.row_count ?? 0;
    return {
      table_name: table.table_name,
      row_count: Number(rowCount).toLocaleString('en-US'),
    };
  });

  return { kind: 'rows', rows };
}

export function registerSummaryCommand(commands: SqlCliCommand[]): void {
  commands.push({
    description: 'Summarize tables with row counts',
    match: /^summary$/i,
    handler: async (_input, client) => querySummary(client),
  });
}
