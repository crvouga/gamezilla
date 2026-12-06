import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertColumnType, parseTableColumnMap } from './column-spec';
import {
  fingerprintForIndexDef,
  fingerprintForPartialIndexDef,
  indexKey,
  partialIndexKey,
} from './index-fingerprint';
import { assertSnakeCaseIdent } from './snake-case';
import type {
  DeclaredColumn,
  IndexDef,
  PartialIndexDef,
  RetiredColumn,
  RetiredTable,
} from './types';
import { MANAGED_IMPLICIT_SET } from './types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseTablesLiteral(
  tablesValue: unknown
): Record<string, Record<string, DeclaredColumn>> {
  if (!isPlainObject(tablesValue)) {
    throw new Error('tables: must be an object');
  }
  const tables: Record<string, Record<string, DeclaredColumn>> = {};
  for (const [tableName, cols] of Object.entries(tablesValue)) {
    assertSnakeCaseIdent(tableName, `tables.${tableName}`);
    tables[tableName] = parseTableColumnMap(tableName, cols);
  }
  return tables;
}

function parseRetiredColumnEntry(entry: unknown, path: string): RetiredColumn {
  if (!isPlainObject(entry)) {
    throw new Error(`${path}: must be { name, type, note }`);
  }
  const name = entry['name'];
  const note = entry['note'];
  if (typeof name !== 'string') {
    throw new Error(`${path}.name must be a string`);
  }
  if (typeof note !== 'string' || note.length === 0) {
    throw new Error(`${path}: note must be a non-empty string`);
  }
  assertSnakeCaseIdent(name, `${path}.name`);
  if (MANAGED_IMPLICIT_SET.has(name)) {
    throw new Error(`${path}: engine-owned column '${name}' cannot be retired`);
  }
  return {
    name,
    type: assertColumnType(entry['type'], `${path}.type`),
    note,
  };
}

export function parseRetiredColumnsLiteral(
  value: unknown,
  tables: Record<string, Record<string, DeclaredColumn>>
): Map<string, RetiredColumn> {
  const retired = new Map<string, RetiredColumn>();
  if (value === undefined) return retired;
  if (!isPlainObject(value)) {
    throw new Error('retiredColumns: must be an object keyed by table');
  }
  for (const [tableName, entries] of Object.entries(value)) {
    if (!(tableName in tables)) {
      throw new Error(`retiredColumns.${tableName}: unknown table`);
    }
    if (!Array.isArray(entries)) {
      throw new Error(`retiredColumns.${tableName}: must be an array`);
    }
    for (let i = 0; i < entries.length; i++) {
      const path = `retiredColumns.${tableName}[${i}]`;
      const parsed = parseRetiredColumnEntry(entries[i], path);
      if (parsed.name in present(tables[tableName], 'tables[tableName]')) {
        throw new Error(
          `${path}: column '${parsed.name}' is still declared on table '${tableName}' — remove it from columns and keep only the retiredColumns entry`
        );
      }
      const key = `${tableName}.${parsed.name}`;
      if (retired.has(key)) {
        throw new Error(`${path}: duplicate retired column '${key}'`);
      }
      retired.set(key, parsed);
    }
  }
  return retired;
}

function parseRetiredTableEntry(entry: unknown, path: string): RetiredTable {
  if (!isPlainObject(entry)) {
    throw new Error(`${path}: must be { domain, name, note }`);
  }
  const name = entry['name'];
  const domain = entry['domain'];
  const note = entry['note'];
  if (typeof name !== 'string' || typeof domain !== 'string') {
    throw new Error(`${path}: domain and name must be strings`);
  }
  if (typeof note !== 'string' || note.length === 0) {
    throw new Error(`${path}: note must be a non-empty string`);
  }
  assertSnakeCaseIdent(domain, `${path}.domain`);
  assertSnakeCaseIdent(name, `${path}.name`);
  return { domain, name, note };
}

export function parseRetiredTablesLiteral(
  value: unknown,
  tables: Record<string, Record<string, DeclaredColumn>>
): Map<string, RetiredTable> {
  const retired = new Map<string, RetiredTable>();
  if (value === undefined) return retired;
  if (!Array.isArray(value)) {
    throw new Error('retiredTables: must be an array');
  }
  for (let i = 0; i < value.length; i++) {
    const path = `retiredTables[${i}]`;
    const entry = parseRetiredTableEntry(value[i], path);
    if (entry.name in tables) {
      throw new Error(
        `${path}: table '${entry.name}' is still declared — remove it from tables and keep only the retiredTables entry`
      );
    }
    if (retired.has(entry.name)) {
      throw new Error(`${path}: duplicate retired table '${entry.name}'`);
    }
    retired.set(entry.name, entry);
  }
  return retired;
}

type IndexParseCtx = {
  tables: Record<string, Record<string, DeclaredColumn>>;
};

function assertIndexColumns(
  path: string,
  table: string,
  columns: string[],
  ctx: IndexParseCtx
): void {
  for (const col of columns) {
    const isManaged = MANAGED_IMPLICIT_SET.has(col);
    if (
      !isManaged &&
      !(col in present(ctx.tables[table], 'ctx.tables[table]'))
    ) {
      throw new Error(`${path}: unknown column '${col}' on table '${table}'`);
    }
    if (col === 'id') {
      throw new Error(
        `${path}: cannot index primary key 'id' (already unique via PK)`
      );
    }
  }
}

function isStringArray(value: unknown[]): value is string[] {
  return value.every((x) => typeof x === 'string');
}

function parseIndexEntry(
  entry: unknown,
  path: string,
  ctx: IndexParseCtx
): IndexDef {
  if (!Array.isArray(entry) || entry.length < 2) {
    throw new Error(`${path}: index must be [table, ...columns]`);
  }
  if (!isStringArray(entry)) {
    throw new Error(`${path}: index elements must be strings`);
  }
  const [firstColumn, ...columns] = entry;
  const table = present(firstColumn, `${path}: index table`);
  if (!(table in ctx.tables)) {
    throw new Error(`${path}: unknown table '${table}'`);
  }
  assertIndexColumns(path, table, columns, ctx);
  const def: IndexDef = [table, ...columns];
  if (fingerprintForIndexDef(def).length > 63) {
    throw new Error(`${path}: computed index name exceeds 63 bytes`);
  }
  return def;
}

export function parseIndexesLiteral(args: {
  value: unknown;
  ctx: IndexParseCtx;
  field: 'indexes' | 'uniqueIndexes';
  unique: boolean;
  crossSeen: Set<string>;
}): IndexDef[] {
  const { value, ctx, field, unique, crossSeen } = args;
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${field}: must be an array`);
  }
  const indexes: IndexDef[] = [];
  const indexSeen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const path = `${field}[${i}]`;
    const def = parseIndexEntry(value[i], path, ctx);
    const key = indexKey(def, unique);
    if (indexSeen.has(key)) {
      throw new Error(`${path}: duplicate index definition`);
    }
    indexSeen.add(key);
    const columnKey = indexKey(def, false);
    if (crossSeen.has(columnKey)) {
      throw new Error(
        `${path}: columns already indexed (indexes and uniqueIndexes must not overlap)`
      );
    }
    crossSeen.add(columnKey);
    indexes.push(def);
  }
  return indexes;
}

function requireStringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || !isStringArray(value)) {
    throw new Error(`${path}: must be a non-empty string array`);
  }
  return value;
}

function parsePartialIndexEntry(
  entry: unknown,
  path: string,
  ctx: IndexParseCtx
): PartialIndexDef {
  if (!isPlainObject(entry)) {
    throw new Error(
      `${path}: partial index must be { table, columns, whereNull }`
    );
  }
  const table = entry['table'];
  if (typeof table !== 'string' || !(table in ctx.tables)) {
    throw new Error(`${path}: unknown table '${String(table)}'`);
  }
  const rawCols = requireStringArray(entry['columns'], `${path}.columns`);
  const rawWhere = requireStringArray(entry['whereNull'], `${path}.whereNull`);
  assertIndexColumns(`${path}.columns`, table, rawCols, ctx);
  const whereNull = [...new Set(rawWhere)].sort();
  assertIndexColumns(`${path}.whereNull`, table, whereNull, ctx);
  const firstCol = present(rawCols[0], `${path}.columns[0]`);
  const firstWhere = present(whereNull[0], `${path}.whereNull[0]`);
  const def: PartialIndexDef = {
    table,
    columns: [firstCol, ...rawCols.slice(1)],
    whereNull: [firstWhere, ...whereNull.slice(1)],
  };
  if (fingerprintForPartialIndexDef(def).length > 63) {
    throw new Error(`${path}: computed index name exceeds 63 bytes`);
  }
  return def;
}

export function parsePartialIndexesLiteral(args: {
  value: unknown;
  ctx: IndexParseCtx;
}): PartialIndexDef[] {
  const { value, ctx } = args;
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('partialIndexes: must be an array');
  }
  const out: PartialIndexDef[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const path = `partialIndexes[${i}]`;
    const def = parsePartialIndexEntry(value[i], path, ctx);
    const key = partialIndexKey(def);
    if (seen.has(key)) {
      throw new Error(`${path}: duplicate partial index definition`);
    }
    seen.add(key);
    out.push(def);
  }
  return out;
}

function isColumnPrefix(
  shorter: readonly string[],
  longer: readonly string[]
): boolean {
  if (shorter.length > longer.length) return false;
  for (let i = 1; i < shorter.length; i++) {
    if (shorter[i] !== longer[i]) return false;
  }
  return true;
}

export function assertNoSchemaPrefixDuplicates(
  indexes: readonly IndexDef[],
  uniqueIndexes: readonly IndexDef[],
  partialIndexes: readonly PartialIndexDef[]
): void {
  const all = [
    ...indexes.map((def) => ({ kind: 'indexes' as const, def })),
    ...uniqueIndexes.map((def) => ({ kind: 'uniqueIndexes' as const, def })),
  ];
  for (let i = 0; i < indexes.length; i++) {
    const ix = present(indexes[i], 'indexes[i]');
    const duplicate = all.find(
      (other) =>
        other.def !== ix &&
        other.def[0] === ix[0] &&
        isColumnPrefix(ix, other.def)
    );
    if (duplicate !== undefined) {
      throw new Error(
        `indexes[${i}]: (${ix.join(', ')}) is prefix-covered by ${duplicate.kind} (${duplicate.def.join(', ')})`
      );
    }
  }
  for (let i = 0; i < partialIndexes.length; i++) {
    const ix = present(partialIndexes[i], 'partialIndexes[i]');
    const whereKey = ix.whereNull.join('\0');
    const duplicate = partialIndexes.find(
      (other) =>
        other !== ix &&
        other.table === ix.table &&
        other.whereNull.join('\0') === whereKey &&
        isColumnPrefix(
          [ix.table, ...ix.columns],
          [other.table, ...other.columns]
        )
    );
    if (duplicate !== undefined) {
      throw new Error(
        `partialIndexes[${i}]: (${ix.table}: ${ix.columns.join(', ')}) is prefix-covered by (${duplicate.columns.join(', ')})`
      );
    }
  }
}
