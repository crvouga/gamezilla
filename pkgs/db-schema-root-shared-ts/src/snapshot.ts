import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ColumnType, ReadonlyDeclaredSchema, Snapshot } from './types';

function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of Object.keys(obj).sort()) {
    out[key] = present(obj[key], 'obj[key]');
  }
  return out;
}

function sortTables(
  tables: ReadonlyDeclaredSchema['tables']
): Snapshot['tables'] {
  const sorted: Record<string, Record<string, ColumnType>> = {};
  for (const table of Object.keys(tables).sort()) {
    const cols: Record<string, ColumnType> = {};
    for (const name of Object.keys(
      present(tables[table], 'tables[table]')
    ).sort()) {
      cols[name] = present(
        present(tables[table], 'tables[table]')[name],
        'tables[table]![name]'
      ).type;
    }
    sorted[table] = cols;
  }
  return sorted;
}

function sortPhysicalOverrides(
  tables: ReadonlyDeclaredSchema['tables']
): Snapshot['physicalOverrides'] {
  const out: Record<
    string,
    Record<string, { postgres?: string; sqlite?: string }>
  > = {};
  for (const table of Object.keys(tables).sort()) {
    const cols: Record<string, { postgres?: string; sqlite?: string }> = {};
    for (const name of Object.keys(
      present(tables[table], 'tables[table]')
    ).sort()) {
      const col = present(
        present(tables[table], 'tables[table]')[name],
        'tables[table]![name]'
      );
      if (
        col.physicalPostgres === undefined &&
        col.physicalSqlite === undefined
      ) {
        continue;
      }
      cols[name] = {
        ...(col.physicalPostgres !== undefined
          ? { postgres: col.physicalPostgres }
          : {}),
        ...(col.physicalSqlite !== undefined
          ? { sqlite: col.physicalSqlite }
          : {}),
      };
    }
    if (Object.keys(cols).length > 0) out[table] = cols;
  }
  return out;
}

function tupleJson(t: readonly unknown[]): string {
  return JSON.stringify(t);
}

function compareCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortRetiredColumns(
  retired: ReadonlyDeclaredSchema['retiredColumns']
): Snapshot['retiredColumns'] {
  const sorted: Record<
    string,
    Record<string, { readonly type: ColumnType; readonly note: string }>
  > = {};
  for (const key of [...retired.keys()].sort(compareCodeUnit)) {
    const entry = present(retired.get(key), 'retired.get(key)');
    const table = key.slice(0, key.lastIndexOf('.'));
    const byColumn = sorted[table] ?? {};
    byColumn[entry.name] = { type: entry.type, note: entry.note };
    sorted[table] = byColumn;
  }
  for (const table of Object.keys(sorted)) {
    sorted[table] = sortKeys(present(sorted[table], 'sorted[table]'));
  }
  return sorted;
}

function sortRetiredTables(
  retired: ReadonlyDeclaredSchema['retiredTables']
): Snapshot['retiredTables'] {
  return [...retired.values()]
    .sort((a, b) => compareCodeUnit(a.name, b.name))
    .map((entry) => ({ name: entry.name, note: entry.note }));
}

export function buildSnapshot(declared: ReadonlyDeclaredSchema): Snapshot {
  const indexes = [...declared.indexes].sort((a, b) =>
    compareCodeUnit(tupleJson(a), tupleJson(b))
  );
  const uniqueIndexes = [...declared.uniqueIndexes].sort((a, b) =>
    compareCodeUnit(tupleJson(a), tupleJson(b))
  );
  const partialIndexes = [...(declared.partialIndexes ?? [])].sort((a, b) =>
    compareCodeUnit(JSON.stringify(a), JSON.stringify(b))
  );
  return {
    tables: sortTables(declared.tables),
    physicalOverrides: sortPhysicalOverrides(declared.tables),
    retiredColumns: sortRetiredColumns(declared.retiredColumns),
    retiredTables: sortRetiredTables(declared.retiredTables),
    indexes,
    uniqueIndexes,
    ...(partialIndexes.length > 0 ? { partialIndexes } : {}),
  };
}
