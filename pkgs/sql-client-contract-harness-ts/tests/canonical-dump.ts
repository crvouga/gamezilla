import { encodeSqlDumpCell } from '@pkgs/sql-client-root-shared-ts/cell-codec';
import type { SqlDumpValue } from '@pkgs/sql-client-root-shared-ts/types';

export type LogicalColumnType =
  | 'uuid'
  | 'text'
  | 'integer'
  | 'boolean'
  | 'timestamp'
  | 'json'
  | 'real'
  | 'blob'
  | 'numeric'
  | 'date';

export const PG_DDL: Record<LogicalColumnType, string> = {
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

export const SQLITE_DDL: Record<LogicalColumnType, string> = {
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

function canonBoolean(value: unknown): SqlDumpValue | undefined {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  if (value === null || value === undefined) return null;
  return undefined;
}

function canonInteger(value: unknown): SqlDumpValue | undefined {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) return undefined;
  const asNumber = Number(value);
  if (Number.isSafeInteger(asNumber) && String(asNumber) === value) {
    return asNumber;
  }
  return value;
}

function canonNumeric(value: unknown): SqlDumpValue | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value !== 'string') return undefined;
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && String(asNumber) === value) {
    return asNumber;
  }
  return value;
}

function canonTemporal(
  value: unknown,
  columnType: 'timestamp' | 'date'
): SqlDumpValue | undefined {
  const toCanon = (iso: string): string =>
    columnType === 'date' ? iso.slice(0, 10) : iso;
  if (value instanceof Date) return toCanon(value.toISOString());
  if (typeof value !== 'string') return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  return toCanon(new Date(parsed).toISOString());
}

function canonReal(value: unknown): SqlDumpValue | undefined {
  if (typeof value !== 'number') return undefined;
  if (!Number.isFinite(value)) return String(value);
  return Math.round(value * 1e6) / 1e6;
}

function canonJson(value: unknown): SqlDumpValue | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    return encodeSqlDumpCell(JSON.parse(value) as unknown);
  } catch {
    return value;
  }
}

type Canonicalizer = (value: unknown) => SqlDumpValue | undefined;

const CANONICALIZERS: Partial<Record<LogicalColumnType, Canonicalizer>> = {
  boolean: canonBoolean,
  integer: canonInteger,
  numeric: canonNumeric,
  timestamp: (value) => canonTemporal(value, 'timestamp'),
  date: (value) => canonTemporal(value, 'date'),
  real: canonReal,
  json: canonJson,
};

export function canonicalizeCell(
  value: unknown,
  columnType: LogicalColumnType
): SqlDumpValue {
  if (typeof value === 'bigint') {
    throw new Error(
      'canonicalizeCell: bigint must be normalized before dump comparison'
    );
  }
  const canonicalizer = CANONICALIZERS[columnType];
  if (canonicalizer === undefined) return encodeSqlDumpCell(value);
  return canonicalizer(value) ?? encodeSqlDumpCell(value);
}

export function canonicalizeRow(
  row: Record<string, unknown>,
  columns: readonly {
    readonly name: string;
    readonly type: LogicalColumnType;
  }[]
): Record<string, SqlDumpValue> {
  const out: Record<string, SqlDumpValue> = {};
  for (const col of columns) {
    out[col.name] = canonicalizeCell(row[col.name], col.type);
  }
  return out;
}

export function canonicalizeRows(
  rows: readonly Record<string, unknown>[],
  columns: readonly {
    readonly name: string;
    readonly type: LogicalColumnType;
  }[]
): readonly Record<string, SqlDumpValue>[] {
  return rows.map((row) => canonicalizeRow(row, columns));
}

export function stableJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

const MAX_SORTED_NODES = 1_000_000;

type SortSlot = {
  readonly source: unknown;
  readonly assign: (sorted: unknown) => void;
};

function scalarOrContainerSlots(slot: SortSlot): SortSlot[] {
  const { source, assign } = slot;
  if (source === null || typeof source !== 'object') {
    assign(source);
    return [];
  }
  if (Array.isArray(source)) {
    const items: unknown[] = new Array(source.length);
    assign(items);
    return source.map((item, index) => ({
      source: item,
      assign: (sorted: unknown) => {
        items[index] = sorted;
      },
    }));
  }
  const out: Record<string, unknown> = {};
  assign(out);
  const keys = Object.keys(source).sort();
  for (const key of keys) out[key] = undefined;
  return keys.map((key) => ({
    source: Reflect.get(source, key),
    assign: (sorted: unknown) => {
      out[key] = sorted;
    },
  }));
}

function sortKeys(root: unknown): unknown {
  let result: unknown = undefined;
  const pending: SortSlot[] = [
    {
      source: root,
      assign: (sorted: unknown) => {
        result = sorted;
      },
    },
  ];
  for (let visited = 0; visited < MAX_SORTED_NODES; visited += 1) {
    const slot = pending.pop();
    if (slot === undefined) return result;
    for (const child of scalarOrContainerSlots(slot)) pending.push(child);
  }
  throw new RangeError(
    `stableJson: value has more than ${MAX_SORTED_NODES} nodes`
  );
}
