import { printBackfillExpression } from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import type {
  CreateTableColumn,
  ServerOperation,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { assertPhysicalPostgres } from '@pkgs/db-schema-root-shared-ts/physical-types';
import { PG_TYPE_SQL } from '@pkgs/db-schema-root-shared-ts/type-map';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { ident, join, raw } from '@pkgs/sql-root-shared-ts/sql';

function pgTypeOf(col: {
  type: keyof typeof PG_TYPE_SQL;
  physicalPostgres?: string;
}): Sql<void> {
  if (col.physicalPostgres !== undefined) {
    assertPhysicalPostgres(col.physicalPostgres, 'physicalPostgres');
    return raw(col.physicalPostgres.toLowerCase());
  }
  return raw(PG_TYPE_SQL[col.type]);
}

function columnDdl(col: CreateTableColumn): Sql<void> {
  const typeSql = pgTypeOf(col);
  if (col.isPrimaryKey) {
    return sql`${ident(col.name)} ${typeSql} primary key`;
  }
  return sql`${ident(col.name)} ${typeSql}`;
}

export function emitServerOperation(
  op: ServerOperation,
  options?: { readonly concurrently?: boolean }
): Sql<unknown> {
  const concurrently = options?.concurrently ?? true;
  switch (op.kind) {
    case 'create_table': {
      const cols = op.columns.map((c) => columnDdl(c));
      return sql`CREATE TABLE ${ident(op.table)} (${join(cols, ', ')})`;
    }
    case 'add_column': {
      const typeSql = pgTypeOf(op);
      return sql`ALTER TABLE ${ident(op.table)} ADD COLUMN ${ident(op.column)} ${typeSql}`;
    }
    case 'backfill': {
      const expression = raw(
        printBackfillExpression(op.expression, 'postgres')
      );
      return sql`UPDATE ${ident(op.table)} SET ${ident(op.column)} = ${expression} WHERE ${ident(op.column)} IS NULL`;
    }
    case 'create_unique_index': {
      const cols = op.columns.map((c) => ident(c));
      return sql`CREATE UNIQUE INDEX ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})`;
    }
    case 'create_index': {
      const cols = op.columns.map((c) => ident(c));
      if (concurrently) {
        return sql`CREATE INDEX CONCURRENTLY IF NOT EXISTS ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})`;
      }
      return sql`CREATE INDEX IF NOT EXISTS ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})`;
    }
    case 'drop_invalid_index': {
      if (concurrently) {
        return sql`DROP INDEX CONCURRENTLY IF EXISTS ${ident(op.name)}`;
      }
      return sql`DROP INDEX IF EXISTS ${ident(op.name)}`;
    }
    case 'drop_not_null':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} DROP NOT NULL`;
    case 'widen_integer':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} TYPE bigint`;
    case 'drop_default':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} DROP DEFAULT`;
  }
}

export function isConcurrentlyUnsupportedError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /concurrently/i.test(message);
}

export const FORBIDDEN_SERVER_DDL =
  /\bDROP TABLE\b|\bDROP COLUMN\b|ALTER (TABLE .+ )?ALTER COLUMN .+ TYPE (?!bigint\b)|\bRENAME\b|\bDROP VIEW\b|\bDROP TYPE\b|\bTRUNCATE\b/i;
