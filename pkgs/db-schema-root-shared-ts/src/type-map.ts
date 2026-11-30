import type { ColumnType, SqlitePhysicalType } from './types';

export const PG_TYPE_SQL: Record<ColumnType, string> = {
  uuid: 'uuid',
  text: 'text',
  integer: 'bigint',
  boolean: 'boolean',
  timestamp: 'timestamptz',
  json: 'jsonb',
  real: 'double precision',
  blob: 'bytea',
  numeric: 'numeric',
  date: 'date',
};

export const SQLITE_TYPE_SQL: Record<ColumnType, SqlitePhysicalType> = {
  uuid: 'TEXT',
  text: 'TEXT',
  integer: 'INTEGER',
  boolean: 'INTEGER',
  timestamp: 'TEXT',
  json: 'TEXT',
  real: 'REAL',
  blob: 'BLOB',
  numeric: 'TEXT',
  date: 'TEXT',
};

export const PG_UDT_TO_TOKEN: Readonly<Record<string, ColumnType>> = {
  uuid: 'uuid',
  text: 'text',
  int8: 'integer',
  int4: 'integer',
  bool: 'boolean',
  timestamptz: 'timestamp',
  jsonb: 'json',
  float8: 'real',
  bytea: 'blob',
  numeric: 'numeric',
  date: 'date',
};

export function pgTypeToToken(
  udtName: string,
  dataType: string
): ColumnType | null {
  const u = udtName.toLowerCase();
  const d = dataType.toLowerCase();
  const fromUdt = PG_UDT_TO_TOKEN[u];
  if (fromUdt) return fromUdt;
  if (d === 'uuid') return 'uuid';
  if (d === 'text') return 'text';
  if (d === 'bigint') return 'integer';
  if (d === 'integer') return 'integer';
  if (d === 'boolean') return 'boolean';
  if (d === 'timestamp with time zone') return 'timestamp';
  if (d === 'jsonb') return 'json';
  if (d === 'double precision' || d === 'real') return 'real';
  if (d === 'bytea') return 'blob';
  if (d === 'numeric' || d === 'decimal') return 'numeric';
  if (d === 'date') return 'date';
  return null;
}

export function sqlitePhysicalOf(token: ColumnType): SqlitePhysicalType {
  return SQLITE_TYPE_SQL[token];
}

export function normalizeSqliteType(
  declared: string
): SqlitePhysicalType | null {
  const t = declared.toUpperCase();
  if (t === 'TEXT' || t === 'INTEGER' || t === 'REAL' || t === 'BLOB') {
    return t;
  }
  return null;
}
export const PG_PHYSICAL_ALIASES: Readonly<Record<string, string>> = {
  int8: 'bigint',
  float8: 'double precision',
  bool: 'boolean',
  'character varying': 'varchar',
  'timestamp with time zone': 'timestamptz',
};

export function normalizePgPhysical(value: string): string {
  const lower = value.toLowerCase();
  return PG_PHYSICAL_ALIASES[lower] ?? lower;
}
