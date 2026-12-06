import { present } from '@pkgs/assert-root-shared-ts/present';
import { backfillColumnReferences } from './backfill-expression';
import type { DialectCaps } from './dialect-caps';
import { asPackageIndexName } from './index-fingerprint';
import type { ServerOperation } from './operations';
import { normalizePgPhysical, PG_TYPE_SQL, SQLITE_TYPE_SQL } from './type-map';
import type {
  IntrospectedCatalog,
  IntrospectedColumn,
  IntrospectedIndex,
} from './types';

export type PlanViolation = {
  readonly index: number;
  readonly kind: ServerOperation['kind'];
  readonly message: string;
};

export type SimulationResult =
  | { readonly ok: true; readonly catalog: IntrospectedCatalog }
  | { readonly ok: false; readonly violation: PlanViolation };

type WorkingTable = { columns: IntrospectedColumn[] };

type Working = {
  readonly caps: DialectCaps;
  readonly tables: Map<string, WorkingTable>;
  readonly indexes: IntrospectedIndex[];
  readonly createdTables: Set<string>;
  readonly addedColumns: Set<string>;
};

const DEFAULT_DROPPABLE: ReadonlySet<string> = new Set([
  'id',
  'created_at',
  'updated_at',
]);

function physicalOf(
  caps: DialectCaps,
  col: {
    readonly type: keyof typeof PG_TYPE_SQL;
    readonly physicalPostgres?: string | undefined;
    readonly physicalSqlite?: string | undefined;
  }
): string {
  if (caps.engine === 'sqlite') {
    return (col.physicalSqlite ?? SQLITE_TYPE_SQL[col.type]).toUpperCase();
  }
  return normalizePgPhysical(col.physicalPostgres ?? PG_TYPE_SQL[col.type]);
}

function columnOf(
  work: Working,
  table: string,
  column: string
): IntrospectedColumn | undefined {
  return work.tables.get(table)?.columns.find((c) => c.name === column);
}

function fail(
  index: number,
  op: ServerOperation,
  message: string
): SimulationResult {
  return { ok: false, violation: { index, kind: op.kind, message } };
}

type Step = string | undefined;

function applyCreateTable(
  work: Working,
  op: Extract<ServerOperation, { kind: 'create_table' }>
): Step {
  if (work.tables.has(op.table)) return `table '${op.table}' already exists`;
  const primary = op.columns.filter((c) => c.isPrimaryKey);
  if (primary.length !== 1 || present(primary[0], 'primary[0]').name !== 'id') {
    return `table '${op.table}' must have exactly the primary key 'id'`;
  }
  const names = new Set(op.columns.map((c) => c.name));
  if (names.size !== op.columns.length) {
    return `table '${op.table}' repeats a column`;
  }
  work.tables.set(op.table, {
    columns: op.columns.map((c) => ({
      name: c.name,
      type: c.type,
      physical: physicalOf(work.caps, c),
      nullable: !c.isPrimaryKey,
      isPrimaryKey: c.isPrimaryKey,
      columnDefault: null,
    })),
  });
  work.createdTables.add(op.table);
  return undefined;
}

function indexColumnsExist(
  work: Working,
  table: string,
  columns: readonly string[]
): Step {
  if (!work.tables.has(table)) return `table '${table}' does not exist`;
  for (const column of columns) {
    if (columnOf(work, table, column) === undefined) {
      return `index column '${table}.${column}' does not exist`;
    }
  }
  return undefined;
}

function applyIndex(
  work: Working,
  op: Extract<ServerOperation, { kind: 'create_index' | 'create_unique_index' }>
): Step {
  const allColumns =
    op.kind === 'create_index' && op.whereNull !== undefined
      ? [...op.columns, ...op.whereNull]
      : op.columns;
  const missing = indexColumnsExist(work, op.table, allColumns);
  if (missing !== undefined) return missing;
  if (asPackageIndexName(op.name) === null) {
    return `index '${op.name}' is not a package-owned fingerprint name`;
  }
  const unique = op.kind === 'create_unique_index';
  if (unique && !work.createdTables.has(op.table)) {
    return `unique index '${op.name}' may only be created on a table created by the same plan`;
  }
  if (unique !== op.name.startsWith('ux_')) {
    return `index '${op.name}' uniqueness disagrees with its name`;
  }
  const existing = work.indexes.find((ix) => ix.name === op.name);
  if (existing !== undefined) {
    return existing.invalid === true
      ? `invalid index '${op.name}' must be dropped before it is rebuilt`
      : `index '${op.name}' already exists`;
  }
  work.indexes.push({
    name: op.name,
    table: op.table,
    columns: [...op.columns],
  });
  return undefined;
}

function applyAddColumn(
  work: Working,
  op: Extract<ServerOperation, { kind: 'add_column' }>
): Step {
  const table = work.tables.get(op.table);
  if (table === undefined) return `table '${op.table}' does not exist`;
  if (work.createdTables.has(op.table)) {
    return `table '${op.table}' was created by this plan; declare the column there`;
  }
  if (columnOf(work, op.table, op.column) !== undefined) {
    return `column '${op.table}.${op.column}' already exists`;
  }
  table.columns.push({
    name: op.column,
    type: op.type,
    physical: physicalOf(work.caps, op),
    nullable: true,
    isPrimaryKey: false,
    columnDefault: null,
  });
  work.addedColumns.add(`${op.table}.${op.column}`);
  return undefined;
}

function applyBackfill(
  work: Working,
  op: Extract<ServerOperation, { kind: 'backfill' }>
): Step {
  if (!work.addedColumns.has(`${op.table}.${op.column}`)) {
    return `backfill of '${op.table}.${op.column}' is only permitted on a column added by the same plan`;
  }
  for (const ref of backfillColumnReferences(op.expression)) {
    if (ref === op.column) return `backfill reads the column it fills`;
    if (columnOf(work, op.table, ref) === undefined) {
      return `backfill reads unknown column '${op.table}.${ref}'`;
    }
  }
  return undefined;
}

function applyDropInvalidIndex(
  work: Working,
  op: Extract<ServerOperation, { kind: 'drop_invalid_index' }>
): Step {
  const at = work.indexes.findIndex((ix) => ix.name === op.name);
  if (at < 0) return `index '${op.name}' does not exist`;
  if (present(work.indexes[at], 'work.indexes[at]').invalid !== true) {
    return `index '${op.name}' is valid; reconcile never drops a valid index`;
  }
  if (asPackageIndexName(op.name) === null) {
    return `index '${op.name}' is not package-owned`;
  }
  work.indexes.splice(at, 1);
  return undefined;
}

function replaceColumn(
  work: Working,
  table: string,
  column: string,
  change: (col: IntrospectedColumn) => IntrospectedColumn
): void {
  const target = present(work.tables.get(table), 'work.tables.get(table)');
  target.columns = target.columns.map((c) =>
    c.name === column ? change(c) : c
  );
}

function repairDropNotNull(
  work: Working,
  table: string,
  column: string,
  col: IntrospectedColumn
): Step {
  if (col.isPrimaryKey || col.name === 'id') {
    return `primary key '${table}.${column}' must stay NOT NULL`;
  }
  if (col.nullable) return `column '${table}.${column}' is nullable`;
  replaceColumn(work, table, column, (c) => ({ ...c, nullable: true }));
  return undefined;
}

function repairWidenInteger(
  work: Working,
  table: string,
  column: string,
  col: IntrospectedColumn
): Step {
  const physical = normalizePgPhysical(col.physical);
  if (col.type !== 'integer' || !['int2', 'int4'].includes(physical)) {
    return `column '${table}.${column}' is not a narrow integer`;
  }
  replaceColumn(work, table, column, (c) => ({ ...c, physical: 'int8' }));
  return undefined;
}

function repairDropDefault(
  work: Working,
  table: string,
  column: string,
  col: IntrospectedColumn
): Step {
  if (!DEFAULT_DROPPABLE.has(column)) {
    return `default of '${table}.${column}' is not droppable`;
  }
  if (col.columnDefault == null || col.columnDefault === '') {
    return `column '${table}.${column}' has no default`;
  }
  replaceColumn(work, table, column, (c) => ({ ...c, columnDefault: null }));
  return undefined;
}

function applyRepair(
  work: Working,
  op: Extract<
    ServerOperation,
    { kind: 'drop_not_null' | 'widen_integer' | 'drop_default' }
  >
): Step {
  const col = columnOf(work, op.table, op.column);
  if (col === undefined) return `column '${op.table}.${op.column}' is absent`;
  switch (op.kind) {
    case 'drop_not_null':
      return repairDropNotNull(work, op.table, op.column, col);
    case 'widen_integer':
      return repairWidenInteger(work, op.table, op.column, col);
    case 'drop_default':
      return repairDropDefault(work, op.table, op.column, col);
  }
}

function checkPermitted(work: Working, op: ServerOperation): Step {
  if (work.caps.permittedOperations.includes(op.kind)) return undefined;
  return `${work.caps.engine} does not permit ${op.kind}`;
}

function applyOperation(work: Working, op: ServerOperation): Step {
  return checkPermitted(work, op) ?? dispatchOperation(work, op);
}

function dispatchOperation(work: Working, op: ServerOperation): Step {
  switch (op.kind) {
    case 'create_table':
      return applyCreateTable(work, op);
    case 'create_index':
    case 'create_unique_index':
      return applyIndex(work, op);
    case 'add_column':
      return applyAddColumn(work, op);
    case 'backfill':
      return applyBackfill(work, op);
    case 'drop_invalid_index':
      return applyDropInvalidIndex(work, op);
    case 'drop_not_null':
    case 'widen_integer':
    case 'drop_default':
      return applyRepair(work, op);
  }
}

function startWorking(
  catalog: IntrospectedCatalog,
  caps: DialectCaps
): Working {
  const tables = new Map<string, WorkingTable>();
  for (const [name, table] of catalog.tables) {
    tables.set(name, { columns: [...table.columns] });
  }
  return {
    caps,
    tables,
    indexes: catalog.indexes.map((ix) => ({ ...ix })),
    createdTables: new Set(),
    addedColumns: new Set(),
  };
}

export function simulatePlan(
  operations: readonly ServerOperation[],
  catalog: IntrospectedCatalog,
  caps: DialectCaps
): SimulationResult {
  const work = startWorking(catalog, caps);
  for (const [index, op] of operations.entries()) {
    const message = applyOperation(work, op);
    if (message !== undefined) return fail(index, op, message);
  }
  const tables = new Map(
    [...work.tables].map(([name, t]) => [name, { name, columns: t.columns }])
  );
  return {
    ok: true,
    catalog: {
      tables,
      indexes: work.indexes,
      allTableNames: new Set([...catalog.allTableNames, ...work.createdTables]),
    },
  };
}
