import { present } from '@pkgs/assert-root-shared-ts/present';
import type { BackfillExpression } from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import { printBackfillExpression } from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { fingerprintForIndexDef } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type {
  ColumnType,
  IntrospectedCatalog,
  IntrospectedColumn,
  IntrospectedIndex,
  ReadonlyDeclaredSchema,
} from '@pkgs/db-schema-root-shared-ts/types';

export const NAMES = [
  'id',
  'created_at',
  'updated_at',
  'deleted_at',
  'alpha',
  'beta',
  'gamma',
  'delta',
] as const;

export const TABLE = 'notes';

export type ExprJson =
  | { readonly k: 'const'; readonly v: number }
  | { readonly k: 'col'; readonly c: number }
  | { readonly k: 'app1'; readonly f: string; readonly e: ExprJson }
  | {
      readonly k: 'app2';
      readonly f: string;
      readonly a: ExprJson;
      readonly b: ExprJson;
    };

export type ColJson = {
  readonly name: number;
  readonly ty: ColumnType;
  readonly nullable: boolean;
  readonly narrow: boolean;
  readonly hasDefault: boolean;
};

export type OpJson =
  | {
      readonly op: 'create_table';
      readonly t: number;
      readonly cols: readonly (readonly [number, string])[];
      readonly uniques: readonly (readonly number[])[];
    }
  | {
      readonly op: 'add_column';
      readonly t: number;
      readonly c: number;
      readonly ty: string;
    }
  | {
      readonly op: 'backfill';
      readonly t: number;
      readonly c: number;
      readonly e: ExprJson;
    }
  | {
      readonly op: 'create_index' | 'drop_invalid_index';
      readonly t: number;
      readonly cols: readonly number[];
    }
  | {
      readonly op: 'drop_not_null' | 'widen_integer' | 'drop_default';
      readonly t: number;
      readonly c: number;
    };

export type ResultJson =
  | { readonly drift: true }
  | {
      readonly ops: readonly OpJson[];
      readonly run?: boolean;
      readonly satisfied?: boolean;
      readonly post?: readonly string[];
      readonly postUniques?: readonly (readonly number[])[];
      readonly postIndexes?: readonly string[];
    };

export type VectorInput = {
  readonly declCols: readonly {
    readonly name: number;
    readonly ty: ColumnType;
    readonly fill: ExprJson | null;
  }[];
  readonly retired: readonly (readonly [number, ColumnType])[];
  readonly uniques: readonly (readonly number[])[];
  readonly indexes: readonly (readonly number[])[];
  readonly table: null | {
    readonly cols: readonly ColJson[];
    readonly uniques: readonly (readonly number[])[];
  };
  readonly dbIndexes: readonly {
    readonly cols: readonly number[];
    readonly valid: boolean;
  }[];
};

export type Vector = {
  readonly input: VectorInput;
  readonly all: ResultJson;
  readonly table: ResultJson;
  readonly index: ResultJson;
};

export type VectorFile = {
  readonly universe: number;
  readonly table: number;
  readonly vectors: readonly Vector[];
};

export function nameOf(index: number): string {
  const name = NAMES[index];
  if (name === undefined) throw new Error(`no column ${String(index)}`);
  return name;
}

export function indexOfName(name: string): number {
  const index = NAMES.indexOf(name);
  if (index < 0) throw new Error(`no column named ${name}`);
  return index;
}

const EXPR_STEP_LIMIT = 4096;

/** How one node of a tree is folded: its children, and how its value is built from theirs. */
type FoldShape<Node, Value> = {
  readonly children: readonly Node[];
  readonly build: (values: readonly Value[]) => Value;
};

type FoldFrame<Node, Value> = {
  readonly shape: FoldShape<Node, Value>;
  readonly values: Value[];
};

function operand<Value>(values: readonly Value[], at: number): Value {
  return present(values[at], 'expression operand');
}

/**
 * Folds a tree bottom-up with an explicit stack, evaluating children left to
 * right as a recursive fold would. A tree needing more than `limit` steps fails.
 */
function foldTree<Node, Value>(
  root: Node,
  shapeOf: (node: Node) => FoldShape<Node, Value>,
  limit: number
): Value {
  const open = (node: Node): FoldFrame<Node, Value> => ({
    shape: shapeOf(node),
    values: [],
  });
  const stack: FoldFrame<Node, Value>[] = [open(root)];
  for (let step = 0; step < limit; step++) {
    const top = present(stack.at(-1), 'expression frame');
    const child = top.shape.children[top.values.length];
    if (child !== undefined) {
      stack.push(open(child));
      continue;
    }
    stack.pop();
    const value = top.shape.build(top.values);
    const parent = stack.at(-1);
    if (parent === undefined) return value;
    parent.values.push(value);
  }
  throw new Error(`expression exceeds ${String(limit)} steps`);
}

function sqlShape(expr: ExprJson): FoldShape<ExprJson, string> {
  switch (expr.k) {
    case 'const':
      return { children: [], build: () => String(expr.v) };
    case 'col': {
      const name = nameOf(expr.c);
      return { children: [], build: () => name };
    }
    case 'app1':
      return {
        children: [expr.e],
        build: (values) => `${expr.f}(${operand(values, 0)})`,
      };
    case 'app2':
      return {
        children: [expr.a, expr.b],
        build: (values) =>
          expr.f === 'concat'
            ? `(${operand(values, 0)} || ${operand(values, 1)})`
            : `${expr.f}(${operand(values, 0)}, ${operand(values, 1)})`,
      };
  }
}

export function exprSql(expr: ExprJson): string {
  return foldTree(expr, sqlShape, EXPR_STEP_LIMIT);
}

type BackfillCall = Extract<BackfillExpression, { kind: 'call' }>;
type BackfillConcat = Extract<BackfillExpression, { kind: 'concat' }>;

function callShape(
  expr: BackfillCall
): FoldShape<BackfillExpression, ExprJson> {
  const [first, second] = expr.args;
  if (expr.fn === 'coalesce' && first !== undefined && second !== undefined)
    return {
      children: [first, second],
      build: (values) => ({
        k: 'app2',
        f: 'coalesce',
        a: operand(values, 0),
        b: operand(values, 1),
      }),
    };
  if (first === undefined) throw new Error('call without arguments');
  return {
    children: [first],
    build: (values) => ({ k: 'app1', f: expr.fn, e: operand(values, 0) }),
  };
}

function concatShape(
  expr: BackfillConcat
): FoldShape<BackfillExpression, ExprJson> {
  const [first, second] = expr.parts;
  if (first === undefined || second === undefined)
    throw new Error('concat needs two parts');
  return {
    children: [first, second],
    build: (values) => ({
      k: 'app2',
      f: 'concat',
      a: operand(values, 0),
      b: operand(values, 1),
    }),
  };
}

function jsonShape(
  expr: BackfillExpression
): FoldShape<BackfillExpression, ExprJson> {
  switch (expr.kind) {
    case 'integer': {
      const value = expr.value;
      return { children: [], build: () => ({ k: 'const', v: value }) };
    }
    case 'column': {
      const c = indexOfName(expr.name);
      return { children: [], build: () => ({ k: 'col', c }) };
    }
    case 'call':
      return callShape(expr);
    case 'concat':
      return concatShape(expr);
    default:
      throw new Error(
        `expression ${expr.kind} is outside the modelled fragment`
      );
  }
}

export function exprJson(expr: BackfillExpression): ExprJson {
  return foldTree(expr, jsonShape, EXPR_STEP_LIMIT);
}

export function declaredFromInput(input: VectorInput): ReadonlyDeclaredSchema {
  const columns: Record<
    string,
    ColumnType | { type: ColumnType; backfill?: { sql: string } }
  > = {};
  for (const col of input.declCols) {
    columns[nameOf(col.name)] =
      col.fill === null
        ? col.ty
        : { type: col.ty, backfill: { sql: exprSql(col.fill) } };
  }
  const names = (def: readonly number[]) => def.map(nameOf);
  const table = defineTable({
    domain: TABLE,
    name: TABLE,
    columns,
    indexes: input.indexes.map(names),
    uniqueIndexes: input.uniques.map(names),
    retiredColumns: input.retired.map(([name, type]) => ({
      name: nameOf(name),
      type,
      note: 'retired',
    })),
  });
  return registerTables([table])._declared;
}

const PG_PHYSICAL: Readonly<Record<string, string>> = {
  text: 'text',
  integer: 'bigint',
  json: 'jsonb',
  timestamp: 'timestamptz',
};

function physicalFor(col: ColJson): string {
  if (col.ty === 'integer' && col.narrow) return 'int4';
  return PG_PHYSICAL[col.ty] ?? col.ty;
}

export function catalogFromInput(input: VectorInput): IntrospectedCatalog {
  const indexes: IntrospectedIndex[] = [];
  for (const ix of input.dbIndexes) {
    indexes.push({
      name: fingerprintForIndexDef([TABLE, ...ix.cols.map(nameOf)], false),
      table: TABLE,
      columns: ix.cols.map(nameOf),
      ...(ix.valid ? {} : { invalid: true }),
    });
  }
  if (input.table === null) {
    return { tables: new Map(), indexes, allTableNames: new Set() };
  }
  for (const unique of input.table.uniques) {
    indexes.push({
      name: fingerprintForIndexDef([TABLE, ...unique.map(nameOf)], true),
      table: TABLE,
      columns: unique.map(nameOf),
    });
  }
  const columns: IntrospectedColumn[] = input.table.cols.map((col) => ({
    name: nameOf(col.name),
    type: col.ty,
    physical: physicalFor(col),
    nullable: col.nullable,
    isPrimaryKey: col.name === 0,
    columnDefault: col.hasDefault ? 'now()' : null,
  }));
  return {
    tables: new Map([[TABLE, { name: TABLE, columns }]]),
    indexes,
    allTableNames: new Set([TABLE]),
  };
}

const CANONICAL_TABLE = 100;

type PlainOperation = Exclude<
  ServerOperation,
  { readonly kind: 'create_unique_index' }
>;

function dropInvalidIndexOp(
  op: Extract<ServerOperation, { kind: 'drop_invalid_index' }>,
  indexKeys: ReadonlyMap<string, readonly number[]>
): OpJson {
  const cols = indexKeys.get(op.name);
  if (cols === undefined) throw new Error(`unknown index ${op.name}`);
  return { op: 'drop_invalid_index', t: CANONICAL_TABLE, cols };
}

function canonicalOp(
  op: PlainOperation,
  indexKeys: ReadonlyMap<string, readonly number[]>
): OpJson {
  const t = CANONICAL_TABLE;
  switch (op.kind) {
    case 'create_table':
      return {
        op: 'create_table',
        t,
        cols: op.columns
          .map((c) => [indexOfName(c.name), c.type] as const)
          .sort((a, b) => a[0] - b[0]),
        uniques: [],
      };
    case 'add_column':
      return { op: 'add_column', t, c: indexOfName(op.column), ty: op.type };
    case 'backfill':
      return {
        op: 'backfill',
        t,
        c: indexOfName(op.column),
        e: exprJson(op.expression),
      };
    case 'create_index':
      return { op: 'create_index', t, cols: op.columns.map(indexOfName) };
    case 'drop_invalid_index':
      return dropInvalidIndexOp(op, indexKeys);
    case 'drop_not_null':
    case 'widen_integer':
    case 'drop_default':
      return { op: op.kind, t, c: indexOfName(op.column) };
  }
}

function attachUniqueIndex(
  out: OpJson[],
  op: Extract<ServerOperation, { kind: 'create_unique_index' }>
): void {
  const last = out.at(-1);
  if (last === undefined || last.op !== 'create_table')
    throw new Error('unique index outside a created table');
  out[out.length - 1] = {
    ...last,
    uniques: [...last.uniques, op.columns.map(indexOfName)],
  };
}

export function canonicalOps(
  operations: readonly ServerOperation[],
  indexKeys: ReadonlyMap<string, readonly number[]>
): readonly OpJson[] {
  const out: OpJson[] = [];
  for (const op of operations) {
    if (op.kind === 'create_unique_index') attachUniqueIndex(out, op);
    else out.push(canonicalOp(op, indexKeys));
  }
  return out;
}

export function indexKeysOf(
  input: VectorInput
): ReadonlyMap<string, readonly number[]> {
  const keys = new Map<string, readonly number[]>();
  for (const ix of input.dbIndexes) {
    keys.set(
      fingerprintForIndexDef([TABLE, ...ix.cols.map(nameOf)], false),
      ix.cols
    );
  }
  return keys;
}

export function postColumn(col: IntrospectedColumn | undefined): string {
  if (col === undefined) return '-';
  const physical = col.physical.toLowerCase();
  const narrow = physical === 'int2' || physical === 'int4';
  const def = col.columnDefault == null || col.columnDefault === '' ? '-' : 'd';
  return `${String(col.type)}:${col.nullable ? 'n' : 'r'}${narrow ? 'w' : '-'}${def}`;
}

export function postColumns(catalog: IntrospectedCatalog): readonly string[] {
  const table = catalog.tables.get(TABLE);
  return NAMES.map((name) =>
    postColumn(table?.columns.find((c) => c.name === name))
  );
}

export function postIndexSummary(catalog: IntrospectedCatalog): {
  readonly uniques: readonly (readonly number[])[];
  readonly plain: readonly string[];
} {
  const uniques: (readonly number[])[] = [];
  const plain: string[] = [];
  for (const ix of catalog.indexes) {
    const cols = ix.columns.map(indexOfName);
    if (ix.name.startsWith('ux_')) uniques.push(cols);
    else plain.push(`${ix.invalid === true ? 'i' : 'v'}:${cols.join(',')}`);
  }
  return { uniques, plain };
}

export function describeExpression(expr: BackfillExpression): string {
  return printBackfillExpression(expr, 'postgres');
}
