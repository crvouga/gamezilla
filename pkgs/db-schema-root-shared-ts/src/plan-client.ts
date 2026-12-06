import { present } from '@pkgs/assert-root-shared-ts/present';
import { resolveBackfill } from './backfill';
import { backfillColumnReferences } from './backfill-expression';
import {
  classifyDelta,
  desiredColumns,
  findColumn,
  uniqueIndexDrift,
} from './compatibility';
import { SQLITE_CAPS } from './dialect-caps';
import {
  asSchemaIdent,
  fingerprintForIndexDef,
  fingerprintForPartialIndexDef,
} from './index-fingerprint';
import type {
  ClientOperation,
  CreateTableColumn,
  PlanClientResult,
} from './operations';
import { sealPlan } from './sealed-plan';
import type {
  DeclaredColumn,
  DriftError,
  IndexDef,
  IntrospectedCatalog,
  PartialIndexDef,
  ReadonlyDeclaredSchema,
} from './types';
import {
  MANAGED_IMPLICIT_COLUMN_NAMES,
  MANAGED_IMPLICIT_COLUMNS,
} from './types';

type CoreResult =
  | { readonly ok: true; readonly operations: readonly ClientOperation[] }
  | { readonly ok: false; readonly drift: readonly DriftError[] };

function toCreateColumn(name: string, col: DeclaredColumn): CreateTableColumn {
  return {
    name: asSchemaIdent(name),
    type: col.type,
    isPrimaryKey: false,
    ...(col.physicalSqlite !== undefined
      ? { physicalSqlite: col.physicalSqlite }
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
  return columns;
}

function indexOperation(
  def: IndexDef,
  unique: boolean
): Extract<ClientOperation, { kind: 'create_index' | 'create_unique_index' }> {
  const [table, ...columns] = def;
  return {
    kind: unique ? 'create_unique_index' : 'create_index',
    name: fingerprintForIndexDef(def, unique),
    table: asSchemaIdent(table),
    columns: columns.map((c) => asSchemaIdent(c)),
  };
}

function planAdditiveColumns(
  tableName: string,
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): ClientOperation[] {
  const existing = present(
    catalog.tables.get(tableName),
    `catalog.tables.get('${tableName}')`
  );
  const desired = desiredColumns(declared, tableName);
  const knownColumns = new Set([
    ...existing.columns.map((c) => c.name),
    ...[...desired.keys()],
  ]);
  const adds: ClientOperation[] = [];
  const backfills: ClientOperation[] = [];
  for (const [colName, col] of desired) {
    if (findColumn(existing, colName)) continue;
    adds.push({
      kind: 'add_column',
      table: asSchemaIdent(tableName),
      column: asSchemaIdent(colName),
      type: col.type,
      ...(col.physicalSqlite !== undefined
        ? { physicalSqlite: col.physicalSqlite }
        : {}),
    });
    const expression = resolveBackfill(col);
    if (
      expression !== null &&
      backfillColumnReferences(expression).every((ref) => knownColumns.has(ref))
    ) {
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

function planTableOps(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): ClientOperation[] {
  const ops: ClientOperation[] = [];
  for (const tableName of Object.keys(declared.tables)) {
    if (catalog.tables.has(tableName)) {
      ops.push(...planAdditiveColumns(tableName, declared, catalog));
      continue;
    }
    ops.push({
      kind: 'create_table',
      table: asSchemaIdent(tableName),
      columns: createTableColumns(declared, tableName),
    });
    for (const def of declared.uniqueIndexes) {
      if (def[0] === tableName) ops.push(indexOperation(def, true));
    }
  }
  return ops;
}

function partialIndexOperation(
  def: PartialIndexDef
): Extract<ClientOperation, { kind: 'create_index' }> {
  return {
    kind: 'create_index',
    name: fingerprintForPartialIndexDef(def),
    table: asSchemaIdent(def.table),
    columns: def.columns.map((c) => asSchemaIdent(c)),
    whereNull: def.whereNull.map((c) => asSchemaIdent(c)),
  };
}

function planIndexOps(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): ClientOperation[] {
  const ops: ClientOperation[] = [];
  const desired = [
    ...declared.indexes.map((def) => indexOperation(def, false)),
    ...(declared.partialIndexes ?? []).map(partialIndexOperation),
  ];
  for (const op of desired) {
    if (catalog.indexes.some((ix) => ix.name === op.name)) continue;
    ops.push(op);
  }
  return ops;
}

function interruptedRebuildDrift(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): DriftError[] {
  return Object.keys(declared.tables)
    .filter(
      (name) =>
        !catalog.tables.has(name) && catalog.allTableNames.has(`_old_${name}`)
    )
    .map((name) => ({
      path: name,
      message: `table '_old_${name}' holds data from an interrupted rebuild by an older build and '${name}' is missing — reconcile refuses to hide it behind a new empty table`,
    }));
}

function planCore(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): CoreResult {
  const classified = classifyDelta({
    declared,
    catalog,
    caps: SQLITE_CAPS,
    mode: 'sqlite',
  });
  const drift = [
    ...classified.drift,
    ...uniqueIndexDrift(declared, catalog),
    ...interruptedRebuildDrift(declared, catalog),
  ];
  if (drift.length > 0) return { ok: false, drift };
  return {
    ok: true,
    operations: [
      ...planTableOps(declared, catalog),
      ...planIndexOps(declared, catalog),
    ],
  };
}

export function planClient(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog
): PlanClientResult {
  const core = planCore(declared, catalog);
  if (!core.ok) return core;
  const { plan, after } = sealPlan(core.operations, catalog, SQLITE_CAPS);
  const residual = planCore(declared, after);
  if (!residual.ok || residual.operations.length > 0) {
    throw new Error(
      'db-schema refused plan: executing it would not reach the declared schema'
    );
  }
  return {
    ok: true,
    operations: Object.freeze([...core.operations]),
    plan,
  };
}
