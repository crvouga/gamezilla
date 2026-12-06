import { present } from '@pkgs/assert-root-shared-ts/present';
import { resolveBackfill } from './backfill';
import type { ClassifiedDelta } from './compatibility';
import {
  classifyDelta,
  desiredColumns,
  findColumn,
  retiredColumnsOf,
  uniqueIndexDrift,
} from './compatibility';
import { POSTGRES_CAPS } from './dialect-caps';
import {
  asPackageIndexName,
  asSchemaIdent,
  fingerprintForIndexDef,
  fingerprintForPartialIndexDef,
} from './index-fingerprint';
import type {
  CreateTableColumn,
  PlanServerResult,
  ServerOperation,
} from './operations';
import { sealPlan } from './sealed-plan';
import type {
  DeclaredColumn,
  DriftError,
  IndexDef,
  IntrospectedCatalog,
  IntrospectedTable,
  PartialIndexDef,
  ReadonlyDeclaredSchema,
} from './types';
import {
  MANAGED_IMPLICIT_COLUMN_NAMES,
  MANAGED_IMPLICIT_COLUMNS,
} from './types';

export type PlanServerOptions = {
  readonly operations?: 'all' | 'table' | 'index';
};

type Selection = NonNullable<PlanServerOptions['operations']>;

type CoreResult =
  | { readonly ok: true; readonly operations: readonly ServerOperation[] }
  | { readonly ok: false; readonly drift: readonly DriftError[] };

function toCreateColumn(name: string, col: DeclaredColumn): CreateTableColumn {
  return {
    name: asSchemaIdent(name),
    type: col.type,
    isPrimaryKey: false,
    ...(col.physicalPostgres !== undefined
      ? { physicalPostgres: col.physicalPostgres }
      : {}),
  };
}

function createTableColumns(
  declared: ReadonlyDeclaredSchema,
  table: string
): CreateTableColumn[] {
  const columns: CreateTableColumn[] = [];
  for (const name of MANAGED_IMPLICIT_COLUMN_NAMES) {
    columns.push({
      name: asSchemaIdent(name),
      type: MANAGED_IMPLICIT_COLUMNS[name],
      isPrimaryKey: name === 'id',
    });
  }
  for (const [name, col] of Object.entries(
    present(declared.tables[table], 'declared.tables[table]')
  )) {
    columns.push(toCreateColumn(name, col));
  }
  for (const retired of retiredColumnsOf(declared, table)) {
    if (
      retired.name in present(declared.tables[table], 'declared.tables[table]')
    )
      continue;
    columns.push({
      name: asSchemaIdent(retired.name),
      type: retired.type,
      isPrimaryKey: false,
    });
  }
  return columns;
}

function indexOperation(
  def: IndexDef,
  unique: boolean
): Extract<ServerOperation, { kind: 'create_index' | 'create_unique_index' }> {
  const [table, ...columns] = def;
  return {
    kind: unique ? 'create_unique_index' : 'create_index',
    name: fingerprintForIndexDef(def, unique),
    table: asSchemaIdent(table),
    columns: columns.map((c) => asSchemaIdent(c)),
  };
}

function partialIndexOperation(
  def: PartialIndexDef
): Extract<ServerOperation, { kind: 'create_index' }> {
  return {
    kind: 'create_index',
    name: fingerprintForPartialIndexDef(def),
    table: asSchemaIdent(def.table),
    columns: def.columns.map((c) => asSchemaIdent(c)),
    whereNull: def.whereNull.map((c) => asSchemaIdent(c)),
  };
}

function createTableWithUniques(
  declared: ReadonlyDeclaredSchema,
  tableName: string
): ServerOperation[] {
  const uniques = declared.uniqueIndexes
    .filter((def) => def[0] === tableName)
    .map((def) => indexOperation(def, true));
  return [
    {
      kind: 'create_table',
      table: asSchemaIdent(tableName),
      columns: createTableColumns(declared, tableName),
    },
    ...uniques,
  ];
}

function missingTableDrift(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): DriftError[] {
  return Object.keys(declared.tables)
    .filter((name) => !catalog.tables.has(name))
    .map((name) => ({
      path: name,
      message:
        'table is missing — the table phase must complete before the index phase',
    }));
}

function checkIndexColsExist(
  table: string,
  columns: readonly string[],
  existing: IntrospectedTable,
  drift: DriftError[]
): void {
  for (const column of columns) {
    if (findColumn(existing, column) !== undefined) continue;
    drift.push({
      path: `${table}.${column}`,
      message:
        'index column is missing — the table phase must complete before the index phase',
    });
  }
}

function missingIndexColumnDrift(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): DriftError[] {
  const drift: DriftError[] = [];
  for (const def of declared.indexes) {
    const existing = catalog.tables.get(def[0]);
    if (existing !== undefined) {
      checkIndexColsExist(def[0], def.slice(1), existing, drift);
    }
  }
  for (const def of declared.partialIndexes ?? []) {
    const existing = catalog.tables.get(def.table);
    if (existing !== undefined) {
      checkIndexColsExist(
        def.table,
        [...def.columns, ...def.whereNull],
        existing,
        drift
      );
    }
  }
  return drift;
}

function planIndexOperations(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): ServerOperation[] {
  const drops: ServerOperation[] = [];
  const creates: ServerOperation[] = [];
  const dropped = new Set<string>();
  for (const ix of catalog.indexes) {
    const branded = asPackageIndexName(ix.name);
    if (branded === null || ix.invalid !== true) continue;
    drops.push({ kind: 'drop_invalid_index', name: branded });
    dropped.add(branded);
  }
  const desiredOps: ServerOperation[] = [
    ...declared.indexes.map((def) => indexOperation(def, false)),
    ...(declared.partialIndexes ?? []).map(partialIndexOperation),
  ];
  for (const op of desiredOps) {
    if (op.kind !== 'create_index') continue;
    const present = catalog.indexes.some(
      (ix) => ix.name === op.name && !dropped.has(ix.name)
    );
    if (!present) creates.push(op);
  }
  return [...drops, ...creates];
}

function planExistingTableColumns(
  declared: ReadonlyDeclaredSchema,
  tableName: string,
  existing: IntrospectedTable
): ServerOperation[] {
  const adds: ServerOperation[] = [];
  const backfills: ServerOperation[] = [];
  for (const retired of retiredColumnsOf(declared, tableName)) {
    if (findColumn(existing, retired.name)) continue;
    adds.push({
      kind: 'add_column',
      table: asSchemaIdent(tableName),
      column: asSchemaIdent(retired.name),
      type: retired.type,
    });
  }
  for (const [colName, col] of desiredColumns(declared, tableName)) {
    if (findColumn(existing, colName)) continue;
    adds.push({
      kind: 'add_column',
      table: asSchemaIdent(tableName),
      column: asSchemaIdent(colName),
      type: col.type,
      ...(col.physicalPostgres !== undefined
        ? { physicalPostgres: col.physicalPostgres }
        : {}),
    });
    const expression = resolveBackfill(col);
    if (expression !== null) {
      backfills.push({
        kind: 'backfill',
        table: asSchemaIdent(tableName),
        column: asSchemaIdent(colName),
        expression,
      });
    }
  }
  return [...adds, ...backfills];
}

const DROP_DEFAULT_COLUMNS: ReadonlySet<string> = new Set([
  'id',
  'created_at',
  'updated_at',
]);

function planRepairs(
  classified: ClassifiedDelta,
  tableName: string
): ServerOperation[] {
  const ops: ServerOperation[] = [];
  for (const delta of classified.columnDeltas) {
    if (delta.kind !== 'repair' || delta.table !== tableName) continue;
    const table = asSchemaIdent(delta.table);
    const column = asSchemaIdent(delta.column);
    if (delta.reason === 'widen integer') {
      ops.push({ kind: 'widen_integer', table, column });
      continue;
    }
    if (delta.reason === 'drop not null') {
      ops.push({ kind: 'drop_not_null', table, column });
    }
  }
  return ops;
}

function planDefaultDrops(
  tableName: string,
  existing: IntrospectedTable
): ServerOperation[] {
  const ops: ServerOperation[] = [];
  for (const col of existing.columns) {
    if (!DROP_DEFAULT_COLUMNS.has(col.name)) continue;
    if (col.columnDefault == null || col.columnDefault === '') continue;
    ops.push({
      kind: 'drop_default',
      table: asSchemaIdent(tableName),
      column: asSchemaIdent(col.name),
    });
  }
  return ops;
}

function planTableOperations(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog,
  classified: ClassifiedDelta,
  tableName: string
): ServerOperation[] {
  const existing = catalog.tables.get(tableName);
  if (!existing) return createTableWithUniques(declared, tableName);
  return [
    ...planRepairs(classified, tableName),
    ...planDefaultDrops(tableName, existing),
    ...planExistingTableColumns(declared, tableName, existing),
  ];
}

function planCore(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog,
  which: Selection
): CoreResult {
  const classified = classifyDelta({
    declared,
    catalog,
    caps: POSTGRES_CAPS,
    mode: 'postgres',
  });
  const drift = [
    ...classified.drift,
    ...uniqueIndexDrift(declared, catalog),
    ...(which === 'index'
      ? [
          ...missingTableDrift(declared, catalog),
          ...missingIndexColumnDrift(declared, catalog),
        ]
      : []),
  ];
  if (drift.length > 0) return { ok: false, drift };
  const tableOps =
    which === 'index'
      ? []
      : Object.keys(declared.tables).flatMap((tableName) =>
          planTableOperations(declared, catalog, classified, tableName)
        );
  const indexOps =
    which === 'table' ? [] : planIndexOperations(declared, catalog);
  return { ok: true, operations: [...tableOps, ...indexOps] };
}

export function planServer(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog,
  options?: PlanServerOptions
): PlanServerResult {
  const which = options?.operations ?? 'all';
  const core = planCore(declared, catalog, which);
  if (!core.ok) return core;
  const { plan, after } = sealPlan(core.operations, catalog, POSTGRES_CAPS);
  const residual = planCore(declared, after, which);
  if (!residual.ok || residual.operations.length > 0) {
    throw new Error(
      'db-schema refused plan: executing it would not reach the declared schema'
    );
  }
  return { ok: true, operations: plan.operations, plan };
}
