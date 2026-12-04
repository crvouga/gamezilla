// @sql-vendor-ok

import { present } from '@pkgs/assert-root-shared-ts/present';
import { pgTypeToToken } from '@pkgs/db-schema-root-shared-ts/type-map';
import type {
  IntrospectedCatalog,
  IntrospectedIndex,
  IntrospectedTable,
  ReadonlyDeclaredSchema,
} from '@pkgs/db-schema-root-shared-ts/types';
import type { PostgresSqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';

export type CatalogReader = Pick<PostgresSqlClient, 'query' | 'dbScope'>;

type ColumnRow = {
  table_name: string;
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
};

type IntrospectedColumnOf = IntrospectedTable['columns'][number];

async function readPrimaryKeySet(
  client: CatalogReader,
  schemaName: string
): Promise<ReadonlySet<string>> {
  const pkRows = await client.query<{
    table_name: string;
    column_name: string;
  }>(sql`
    SELECT tc.table_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = ${schemaName}
      AND tc.constraint_type = 'PRIMARY KEY'
  `);
  return new Set(pkRows.map((r) => `${r.table_name}.${r.column_name}`));
}

function toIntrospectedColumn(
  row: ColumnRow,
  pkSet: ReadonlySet<string>
): IntrospectedColumnOf {
  const token = pgTypeToToken(row.udt_name, row.data_type);
  return {
    name: row.column_name,
    type: token ?? row.udt_name,
    physical: row.udt_name,
    nullable: row.is_nullable === 'YES',
    isPrimaryKey: pkSet.has(`${row.table_name}.${row.column_name}`),
    columnDefault: row.column_default,
  };
}

function groupDeclaredColumns(
  colRows: readonly ColumnRow[],
  declaredSet: ReadonlySet<string>,
  pkSet: ReadonlySet<string>
): Map<string, IntrospectedColumnOf[]> {
  const byTable = new Map<string, IntrospectedColumnOf[]>();
  for (const row of colRows) {
    if (!declaredSet.has(row.table_name)) continue;
    const cols = byTable.get(row.table_name) ?? [];
    cols.push(toIntrospectedColumn(row, pkSet));
    byTable.set(row.table_name, cols);
  }
  return byTable;
}

async function readDeclaredPostgresTables(
  client: CatalogReader,
  schemaName: string,
  declaredSet: ReadonlySet<string>
): Promise<Map<string, IntrospectedTable>> {
  const tables = new Map<string, IntrospectedTable>();
  if (declaredSet.size === 0) return tables;

  const colRows = await client.query<ColumnRow>(sql`
    SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = ${schemaName}
    ORDER BY table_name, ordinal_position
  `);

  const pkSet = await readPrimaryKeySet(client, schemaName);
  for (const [name, columns] of groupDeclaredColumns(
    colRows,
    declaredSet,
    pkSet
  )) {
    tables.set(name, { name, columns });
  }
  return tables;
}

async function readInvalidIndexNames(
  client: CatalogReader,
  schemaName: string
): Promise<ReadonlySet<string>> {
  const rows = await client.query<{ name: string }>(sql`
    SELECT c.relname AS name
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ${schemaName}
      AND NOT i.indisvalid
  `);
  return new Set(rows.map((r) => r.name));
}

async function readPostgresIndexes(
  client: CatalogReader,
  schemaName: string,
  declaredSet: ReadonlySet<string>
): Promise<IntrospectedIndex[]> {
  const indexRows = await client.query<{
    indexname: string;
    tablename: string;
    indexdef: string;
  }>(sql`
    SELECT indexname, tablename, indexdef
    FROM pg_indexes
    WHERE schemaname = ${schemaName}
  `);
  const invalid = await readInvalidIndexNames(client, schemaName);

  const indexes: IntrospectedIndex[] = [];
  for (const row of indexRows) {
    if (!declaredSet.has(row.tablename)) continue;
    const match = /\(([^)]+)\)\s*(?:WHERE.*)?$/.exec(row.indexdef);
    const columns = match
      ? present(match[1], 'match[1]')
          .split(',')
          .map((c) => c.trim().replace(/^"|"$/g, ''))
      : [];
    indexes.push({
      name: row.indexname,
      table: row.tablename,
      columns,
      ...(invalid.has(row.indexname) ? { invalid: true } : {}),
    });
  }
  return indexes;
}

export async function readPostgresCatalog(
  client: CatalogReader,
  declared: ReadonlyDeclaredSchema
): Promise<IntrospectedCatalog> {
  const schemaName = client.dbScope.schema;
  const declaredSet = new Set(Object.keys(declared.tables));

  const allTables = await client.query<{ table_name: string }>(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = ${schemaName}
      AND table_type = 'BASE TABLE'
  `);
  const allTableNames = new Set(allTables.map((r) => r.table_name));

  const tables = await readDeclaredPostgresTables(
    client,
    schemaName,
    declaredSet
  );
  const indexes = await readPostgresIndexes(client, schemaName, declaredSet);

  return { tables, indexes, allTableNames };
}

export function createSchemaSql(schemaName: string): Sql<unknown> {
  return raw(`CREATE SCHEMA IF NOT EXISTS ${quotePgIdent(schemaName)}`);
}

export const RECONCILE_ADVISORY_LOCK_KEY = '872014001234567890';

export function reconcileLockSql(): Sql<Record<string, unknown>> {
  return sql`SELECT pg_advisory_xact_lock(${RECONCILE_ADVISORY_LOCK_KEY}::bigint) AS locked`;
}
