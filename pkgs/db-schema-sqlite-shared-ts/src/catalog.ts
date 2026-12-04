// @sql-vendor-ok

import { normalizeSqliteType } from '@pkgs/db-schema-root-shared-ts/type-map';
import type {
  IntrospectedCatalog,
  IntrospectedColumn,
  IntrospectedIndex,
  IntrospectedTable,
} from '@pkgs/db-schema-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

type BatchedColumnRow = {
  readonly table_name: string;
  readonly table_sql: string | null;
  readonly name: string;
  readonly type: string;
  readonly is_notnull: number;
  readonly pk: number;
};

type BatchedIndexRow = {
  readonly table_name: string;
  readonly index_name: string;
  readonly column_name: string;
};

const ALL_COLUMNS_SQL = raw<BatchedColumnRow>(
  `SELECT m.name AS table_name, m.sql AS table_sql, ti.name, ti.type, ti."notnull" AS is_notnull, ti.pk
   FROM sqlite_master AS m
   JOIN pragma_table_info(m.name) AS ti
   WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%'
   ORDER BY m.name, ti.cid`
);

const ALL_INDEXES_SQL = raw<BatchedIndexRow>(
  `SELECT m.name AS table_name, il.name AS index_name, ii.name AS column_name
   FROM sqlite_master AS m
   JOIN pragma_index_list(m.name) AS il
   JOIN pragma_index_info(il.name) AS ii
   WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND il.origin != 'pk'
   ORDER BY m.name, il.name, ii.seqno`
);

const STRICT_TABLE = /\bSTRICT\b/i;

function toIntrospectedColumn(row: BatchedColumnRow): IntrospectedColumn {
  const physical = normalizeSqliteType(row.type) ?? row.type.toUpperCase();
  const strictPrimaryKey =
    row.pk > 0 && row.table_sql !== null && STRICT_TABLE.test(row.table_sql);
  return {
    name: row.name,
    type: physical,
    physical,
    nullable: !strictPrimaryKey && row.is_notnull === 0,
    isPrimaryKey: row.pk > 0,
  };
}

function collectTables(
  rows: readonly BatchedColumnRow[],
  inspect?: ReadonlySet<string>
): {
  readonly allTableNames: Set<string>;
  readonly tables: Map<string, IntrospectedTable>;
} {
  const allTableNames = new Set<string>();
  const columnsByTable = new Map<string, IntrospectedColumn[]>();
  for (const row of rows) {
    allTableNames.add(row.table_name);
    if (inspect !== undefined && !inspect.has(row.table_name)) continue;
    const cols = columnsByTable.get(row.table_name) ?? [];
    cols.push(toIntrospectedColumn(row));
    columnsByTable.set(row.table_name, cols);
  }
  const tables = new Map<string, IntrospectedTable>();
  for (const [name, columns] of columnsByTable) {
    tables.set(name, { name, columns });
  }
  return { allTableNames, tables };
}

function collectIndexes(
  rows: readonly BatchedIndexRow[],
  inspect?: ReadonlySet<string>
): IntrospectedIndex[] {
  const grouped = new Map<
    string,
    { name: string; table: string; columns: string[] }
  >();
  for (const row of rows) {
    if (inspect !== undefined && !inspect.has(row.table_name)) continue;
    const key = `${row.table_name}\0${row.index_name}`;
    const existing = grouped.get(key);
    if (existing !== undefined) {
      existing.columns.push(row.column_name);
    } else {
      grouped.set(key, {
        name: row.index_name,
        table: row.table_name,
        columns: [row.column_name],
      });
    }
  }
  return [...grouped.values()];
}

export function sliceSqliteCatalog(
  catalog: IntrospectedCatalog,
  inspect: ReadonlySet<string>
): IntrospectedCatalog {
  const tables = new Map<string, IntrospectedTable>();
  for (const name of inspect) {
    const table = catalog.tables.get(name);
    if (table !== undefined) tables.set(name, table);
  }
  return {
    tables,
    indexes: catalog.indexes.filter((ix) => inspect.has(ix.table)),
    allTableNames: catalog.allTableNames,
  };
}

export async function readSqliteTableNames(
  client: SqlClient
): Promise<Set<string>> {
  const rows = await client.query<{ name: string }>(
    raw(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
    )
  );
  return new Set(rows.map((row) => row.name));
}

export async function readSqliteCatalog(
  client: SqlClient,
  inspect?: ReadonlySet<string>
): Promise<IntrospectedCatalog> {
  const colRows = await client.query<BatchedColumnRow>(ALL_COLUMNS_SQL);
  const { allTableNames, tables } = collectTables(colRows, inspect);
  if (tables.size === 0) {
    return { tables, indexes: [], allTableNames };
  }
  const indexRows = await client.query<BatchedIndexRow>(ALL_INDEXES_SQL);
  return {
    tables,
    indexes: collectIndexes(indexRows, inspect),
    allTableNames,
  };
}
