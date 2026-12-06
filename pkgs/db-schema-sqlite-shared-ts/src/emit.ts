import { printBackfillExpression } from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import type {
  ClientOperation,
  CreateTableColumn,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { assertPhysicalSqlite } from '@pkgs/db-schema-root-shared-ts/physical-types';
import { SQLITE_TYPE_SQL } from '@pkgs/db-schema-root-shared-ts/type-map';
import type { ColumnType } from '@pkgs/db-schema-root-shared-ts/types';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { ident, join, raw } from '@pkgs/sql-root-shared-ts/sql';

function sqliteTypeOf(col: {
  type: ColumnType;
  physicalSqlite?: string;
}): string {
  if (col.physicalSqlite === undefined) return SQLITE_TYPE_SQL[col.type];
  assertPhysicalSqlite(col.physicalSqlite, 'physicalSqlite');
  return col.physicalSqlite.toUpperCase();
}

function columnDdl(col: CreateTableColumn): Sql<void> {
  const typeSql = raw(sqliteTypeOf(col));
  if (col.isPrimaryKey) {
    return sql`${ident(col.name)} ${typeSql} PRIMARY KEY`;
  }
  return sql`${ident(col.name)} ${typeSql}`;
}

export function emitClientOperation(op: ClientOperation): Sql<unknown> {
  switch (op.kind) {
    case 'create_table': {
      const cols = op.columns.map((c) => columnDdl(c));
      return sql`CREATE TABLE ${ident(op.table)} (${join(cols, ', ')}) STRICT`;
    }
    case 'add_column': {
      const typeSql = raw(sqliteTypeOf(op));
      return sql`ALTER TABLE ${ident(op.table)} ADD COLUMN ${ident(op.column)} ${typeSql}`;
    }
    case 'backfill': {
      const expression = raw(printBackfillExpression(op.expression, 'sqlite'));
      return sql`UPDATE ${ident(op.table)} SET ${ident(op.column)} = ${expression} WHERE ${ident(op.column)} IS NULL`;
    }
    case 'create_unique_index': {
      const cols = op.columns.map((c) => ident(c));
      return sql`CREATE UNIQUE INDEX ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})`;
    }
    case 'create_index': {
      const cols = op.columns.map((c) => ident(c));
      const whereClause =
        op.whereNull !== undefined && op.whereNull.length > 0
          ? sql` WHERE ${join(
              op.whereNull.map((c) => sql`${ident(c)} IS NULL`),
              ' AND '
            )}`
          : raw('');
      return sql`CREATE INDEX ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})${whereClause}`;
    }
  }
}
