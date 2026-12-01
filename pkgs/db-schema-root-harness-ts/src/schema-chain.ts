import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { ColumnType, Schema } from '@pkgs/db-schema-root-shared-ts/types';

export type Mutation =
  | {
      readonly kind: 'addColumn';
      readonly table: number;
      readonly type: 'text' | 'integer';
      readonly backfilled: boolean;
    }
  | { readonly kind: 'addTable'; readonly unique: boolean }
  | {
      readonly kind: 'retireColumn';
      readonly table: number;
      readonly column: number;
    }
  | {
      readonly kind: 'addIndex';
      readonly table: number;
      readonly column: number;
    };

type ColumnState = {
  readonly name: string;
  readonly type: 'text' | 'integer';
  readonly backfilled: boolean;
};

type TableState = {
  readonly name: string;
  readonly columns: readonly ColumnState[];
  readonly retired: readonly ColumnState[];
  readonly indexes: readonly string[];
  readonly uniques: readonly string[];
};

export type ChainVersion = {
  readonly schema: Schema;
  readonly tables: readonly TableState[];
};

function initialTables(): readonly TableState[] {
  return [
    {
      name: 'w',
      columns: [{ name: 'body', type: 'text', backfilled: false }],
      retired: [],
      indexes: [],
      uniques: [],
    },
  ];
}

function pick<T>(items: readonly T[], at: number): T | undefined {
  return items.length === 0 ? undefined : items[at % items.length];
}

function replaceTable(
  tables: readonly TableState[],
  target: TableState,
  next: TableState
): readonly TableState[] {
  return tables.map((table) => (table === target ? next : table));
}

export function applyMutation(
  tables: readonly TableState[],
  mutation: Mutation,
  counter: number
): readonly TableState[] {
  if (mutation.kind === 'addTable') {
    const name = `w_${String(counter)}`;
    const column = {
      name: `c${String(counter)}`,
      type: 'text',
      backfilled: false,
    } as const;
    return [
      ...tables,
      {
        name,
        columns: [column],
        retired: [],
        indexes: [],
        uniques: mutation.unique ? [column.name] : [],
      },
    ];
  }
  const table = pick(tables, mutation.table);
  if (table === undefined) return tables;
  if (mutation.kind === 'addColumn') {
    const column: ColumnState = {
      name: `c${String(counter)}`,
      type: mutation.type,
      backfilled: mutation.backfilled && mutation.type === 'integer',
    };
    return replaceTable(tables, table, {
      ...table,
      columns: [...table.columns, column],
    });
  }
  const column = pick(table.columns, mutation.column);
  if (column === undefined) return tables;
  if (mutation.kind === 'retireColumn') {
    if (table.columns.length <= 1) return tables;
    return replaceTable(tables, table, {
      ...table,
      columns: table.columns.filter((c) => c !== column),
      retired: [...table.retired, { ...column, backfilled: false }],
      indexes: table.indexes.filter((index) => index !== column.name),
    });
  }
  if (
    table.indexes.includes(column.name) ||
    table.uniques.includes(column.name)
  )
    return tables;
  return replaceTable(tables, table, {
    ...table,
    indexes: [...table.indexes, column.name],
  });
}

function toSchema(tables: readonly TableState[]): Schema {
  return registerTables(
    tables.map((table) =>
      defineTable({
        domain: 'w',
        name: table.name,
        columns: Object.fromEntries(
          table.columns.map((column) => [
            column.name,
            column.backfilled
              ? { type: column.type as ColumnType, backfill: { sql: '0' } }
              : column.type,
          ])
        ),
        indexes: table.indexes,
        uniqueIndexes: table.uniques,
        retiredColumns: table.retired.map((column) => ({
          name: column.name,
          type: column.type,
          note: 'retired by the simulation',
        })),
      })
    )
  );
}

export function buildChain(
  mutations: readonly Mutation[]
): readonly ChainVersion[] {
  let tables = initialTables();
  const versions: ChainVersion[] = [{ schema: toSchema(tables), tables }];
  for (const [at, mutation] of mutations.entries()) {
    tables = applyMutation(tables, mutation, at + 1);
    versions.push({ schema: toSchema(tables), tables });
  }
  return versions;
}
