import {
  type BackfillExpression,
  printBackfillExpression,
} from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import type {
  CreateTableColumn,
  ServerOperation,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { assertPhysicalPostgres } from '@pkgs/db-schema-root-shared-ts/physical-types';
import { PG_TYPE_SQL } from '@pkgs/db-schema-root-shared-ts/type-map';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { ident, join, raw } from '@pkgs/sql-root-shared-ts/sql';

export function pgStatStatementsExtensionSql(): Sql<void> {
  return sql`CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA public`;
}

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

type IndexServerOperation = Extract<
  ServerOperation,
  { kind: 'create_index' | 'drop_invalid_index' }
>;

function emitIndexOperation(
  op: IndexServerOperation,
  concurrently: boolean
): Sql<unknown> {
  if (op.kind === 'drop_invalid_index') {
    if (concurrently) {
      return sql`DROP INDEX CONCURRENTLY IF EXISTS ${ident(op.name)}`;
    }
    return sql`DROP INDEX IF EXISTS ${ident(op.name)}`;
  }
  const cols = op.columns.map((c) => ident(c));
  const whereClause =
    op.whereNull !== undefined && op.whereNull.length > 0
      ? sql` WHERE ${join(
          op.whereNull.map((c) => sql`${ident(c)} IS NULL`),
          ' AND '
        )}`
      : raw('');
  if (concurrently) {
    return sql`CREATE INDEX CONCURRENTLY IF NOT EXISTS ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})${whereClause}`;
  }
  return sql`CREATE INDEX IF NOT EXISTS ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})${whereClause}`;
}

function emitCreateTable(
  op: Extract<ServerOperation, { kind: 'create_table' }>
): Sql<unknown> {
  const cols = op.columns.map((c) => columnDdl(c));
  return sql`CREATE TABLE ${ident(op.table)} (${join(cols, ', ')})`;
}

function emitBackfill(
  op: Extract<ServerOperation, { kind: 'backfill' }>
): Sql<unknown> {
  const expression = raw(printBackfillExpression(op.expression, 'postgres'));
  return sql`UPDATE ${ident(op.table)} SET ${ident(op.column)} = ${expression} WHERE ${ident(op.column)} IS NULL`;
}

function concurrentlyOption(options?: {
  readonly concurrently?: boolean;
}): boolean {
  return options?.concurrently ?? true;
}

export function emitServerOperation(
  op: ServerOperation,
  options?: { readonly concurrently?: boolean }
): Sql<unknown> {
  const concurrently = concurrentlyOption(options);
  switch (op.kind) {
    case 'create_table':
      return emitCreateTable(op);
    case 'add_column': {
      const typeSql = pgTypeOf(op);
      return sql`ALTER TABLE ${ident(op.table)} ADD COLUMN ${ident(op.column)} ${typeSql}`;
    }
    case 'backfill':
      return emitBackfill(op);
    case 'create_unique_index': {
      const cols = op.columns.map((c) => ident(c));
      return sql`CREATE UNIQUE INDEX ${ident(op.name)} ON ${ident(op.table)} (${join(cols, ', ')})`;
    }
    case 'create_index':
    case 'drop_invalid_index':
      return emitIndexOperation(op, concurrently);
    case 'drop_not_null':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} DROP NOT NULL`;
    case 'widen_integer':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} TYPE bigint`;
    case 'drop_default':
      return sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} DROP DEFAULT`;
  }
}

export function emitAddColumnWithConstant(
  op: Extract<ServerOperation, { kind: 'add_column' }>,
  value: BackfillExpression
): readonly Sql<unknown>[] {
  const literal = raw(printBackfillExpression(value, 'postgres'));
  return [
    sql`ALTER TABLE ${ident(op.table)} ADD COLUMN ${ident(op.column)} ${pgTypeOf(op)} DEFAULT ${literal}`,
    sql`ALTER TABLE ${ident(op.table)} ALTER COLUMN ${ident(op.column)} DROP DEFAULT`,
  ];
}

export function isConcurrentlyUnsupportedError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /concurrently/i.test(message);
}

export const FORBIDDEN_SERVER_DDL =
  /\bDROP TABLE\b|\bDROP COLUMN\b|ALTER (TABLE .+ )?ALTER COLUMN .+ TYPE (?!bigint\b)|\bRENAME\b|\bDROP VIEW\b|\bDROP TYPE\b|\bTRUNCATE\b/i;
