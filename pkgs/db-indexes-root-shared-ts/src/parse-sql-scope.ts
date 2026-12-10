import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlAntiPattern } from './types';

export type AstNode = Record<string, unknown>;

function isAstNode(value: unknown): value is AstNode {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function asNode(value: unknown): AstNode | undefined {
  if (isAstNode(value)) return value;
  return undefined;
}

export function identifierValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value.toLowerCase();
  const node = asNode(value);
  if (node === undefined) return undefined;
  const expr = asNode(node['expr']);
  if (typeof expr?.['value'] === 'string') return expr['value'].toLowerCase();
  if (typeof node['value'] === 'string') return node['value'].toLowerCase();
  return undefined;
}

export type Relation = {
  readonly table: string;
  readonly qualifier: string;
  readonly on: unknown;
};

export function fromJoinOns(from: unknown): unknown[] {
  if (!Array.isArray(from)) return [];
  const ons: unknown[] = [];
  for (const item of from) {
    const on = asNode(item)?.['on'];
    if (on !== undefined && on !== null) ons.push(on);
  }
  return ons;
}

export type ColumnScope = {
  readonly relation: Relation;
  readonly relations: readonly Relation[];
};

export function scopedColumn(
  expr: unknown,
  scope: ColumnScope
): string | undefined {
  const node = asNode(expr);
  if (node?.['type'] !== 'column_ref') return undefined;
  const name = identifierValue(node['column']);
  if (name === undefined) return undefined;
  const qualifier = identifierValue(node['table']);
  if (qualifier !== undefined) {
    return qualifier === scope.relation.qualifier ? name : undefined;
  }
  assert.ok(
    name === '*' || scope.relations.length === 1,
    `ambiguous unqualified column: ${name}`
  );
  return name;
}

const MAX_AST_STEPS = 65_536;
const NON_SARGABLE_FNS = new Set(['lower', 'upper']);

function walkAst(
  roots: readonly unknown[],
  visit: (node: AstNode) => readonly unknown[],
  label: string
): void {
  const pending: unknown[] = [...roots].reverse();
  for (let step = 0; step < MAX_AST_STEPS; step++) {
    const item = pending.pop();
    if (item === undefined) return;
    if (Array.isArray(item)) {
      const items: readonly unknown[] = item;
      for (let i = items.length - 1; i >= 0; i--) pending.push(items[i]);
      continue;
    }
    const node = asNode(item);
    if (node === undefined) continue;
    const children = visit(node);
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  assert.ok(pending.length === 0, `${label}: exceeds ${String(MAX_AST_STEPS)}`);
}

function childValues(node: AstNode): unknown[] {
  const out: unknown[] = [];
  for (const key of Object.keys(node)) out.push(node[key]);
  return out;
}

function nonSelectChildren(node: AstNode): unknown[] {
  if (node['type'] === 'select') return [];
  return childValues(node);
}

function functionNameOf(node: AstNode): string | undefined {
  if (node['type'] !== 'function') return undefined;
  const direct = identifierValue(node['name']);
  if (direct !== undefined) return direct;
  const nameObj = asNode(node['name']);
  const parts = nameObj?.['name'];
  if (!Array.isArray(parts) || parts.length === 0) return undefined;
  return identifierValue(parts[parts.length - 1]);
}

function columnKeyOf(node: AstNode): string | undefined {
  if (node['type'] !== 'column_ref') return undefined;
  const col = identifierValue(node['column']);
  if (col === undefined || col === '*') return undefined;
  const table = identifierValue(node['table']) ?? '';
  return `${table}.${col}`;
}

function collectPredicateColumns(expr: unknown): Set<string> {
  const cols = new Set<string>();
  walkAst(
    [expr],
    (node) => {
      if (node['type'] === 'select') return [];
      const key = columnKeyOf(node);
      if (key !== undefined) cols.add(key);
      return childValues(node);
    },
    'predicate column scan'
  );
  return cols;
}

function isSubset(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function formatColumns(cols: ReadonlySet<string>): string {
  return [...cols].sort().join(', ');
}

function checkOrNode(node: AstNode, out: SqlAntiPattern[]): void {
  const leftCols = collectPredicateColumns(node['left']);
  const rightCols = collectPredicateColumns(node['right']);
  if (leftCols.size === 0 || rightCols.size === 0) return;
  const subset = isSubset(leftCols, rightCols) || isSubset(rightCols, leftCols);
  const equalMultiCol =
    leftCols.size >= 2 &&
    rightCols.size === leftCols.size &&
    isSubset(leftCols, rightCols);
  if (!subset || equalMultiCol) {
    out.push({
      reason: 'cross_column_or',
      detail: `cross-column OR across (${formatColumns(leftCols)}) and (${formatColumns(rightCols)}); rewrite with UNION / UNION ALL`,
    });
  }
}

function checkPredicateTree(expr: unknown, out: SqlAntiPattern[]): void {
  if (expr === undefined || expr === null) return;
  walkAst(
    [expr],
    (node) => {
      if (node['type'] === 'select') return [];
      const fnName = functionNameOf(node);
      if (fnName !== undefined && NON_SARGABLE_FNS.has(fnName)) {
        const cols = collectPredicateColumns(node['args']);
        if (cols.size > 0) {
          out.push({
            reason: 'non_sargable_function',
            detail: `non-sargable ${fnName.toUpperCase()}(${formatColumns(cols)}) in predicate`,
          });
        }
      }
      if (
        node['type'] === 'binary_expr' &&
        String(node['operator'] ?? '').toUpperCase() === 'OR'
      ) {
        checkOrNode(node, out);
      }
      return nonSelectChildren(node);
    },
    'predicate anti-pattern scan'
  );
}

function checkSelectProjection(columns: unknown, out: SqlAntiPattern[]): void {
  if (!Array.isArray(columns)) return;
  let found = false;
  walkAst(
    columns,
    (node) => {
      if (found) return [];
      if (node['type'] === 'select') {
        found = true;
        out.push({
          reason: 'correlated_select_subquery',
          detail:
            'scalar subquery inside SELECT list; rewrite as a CTE or JOIN',
        });
        return [];
      }
      return childValues(node);
    },
    'select projection scan'
  );
}

export function detectSqlAntiPatterns(
  selectNodes: readonly AstNode[]
): SqlAntiPattern[] {
  const found: SqlAntiPattern[] = [];
  for (const node of selectNodes) {
    checkSelectProjection(node['columns'], found);
    checkPredicateTree(node['where'], found);
    for (const onClause of fromJoinOns(node['from'])) {
      checkPredicateTree(onClause, found);
    }
  }
  return found;
}

export const MAX_WALK_DEPTH = 64;
export const MAX_WALK_STEPS = 262_144;

export function walkInOrder<Item>(
  roots: readonly Item[],
  visit: (item: Item) => readonly Item[],
  limit: number,
  label: string
): void {
  const pending = [...roots].reverse();
  for (let step = 0; step < limit; step++) {
    const item = pending.pop();
    if (item === undefined) return;
    pending.push(...[...visit(item)].reverse());
  }
  assert.ok(pending.length === 0, `${label}: exceeds ${String(limit)} steps`);
}

export type FlatPred = {
  readonly equality: readonly string[];
  readonly joinEquality: readonly string[];
  readonly pkJoinEquality: readonly string[];
  readonly range: readonly string[];
  readonly partial: string | null;
};

export type PredAccum = {
  equality: string[];
  joinEquality: string[];
  pkJoinEquality: string[];
  range: string[];
  orGroups: [PredAccum, PredAccum][];
  partial: string | null;
};

export function emptyPred(): PredAccum {
  return {
    equality: [],
    joinEquality: [],
    pkJoinEquality: [],
    range: [],
    orGroups: [],
    partial: null,
  };
}

const PK_COLUMN = 'id';
const RANGE_OPS = new Set(['>', '>=', '<', '<=', 'BETWEEN', 'LIKE', 'ILIKE']);

function isColumnRef(expr: unknown): boolean {
  return asNode(expr)?.['type'] === 'column_ref';
}

function isOuterColumn(expr: unknown, scope: ColumnScope): boolean {
  const qualifier = identifierValue(asNode(expr)?.['table']);
  return (
    qualifier !== undefined &&
    !scope.relations.some((relation) => relation.qualifier === qualifier)
  );
}

function recordEquality(
  column: string,
  otherSide: unknown,
  acc: PredAccum,
  scope: ColumnScope
): void {
  if (!isColumnRef(otherSide) || isOuterColumn(otherSide, scope)) {
    acc.equality.push(column);
  } else if (identifierValue(asNode(otherSide)?.['column']) === PK_COLUMN) {
    acc.pkJoinEquality.push(column);
  } else acc.joinEquality.push(column);
}

type Recording = { readonly acc: PredAccum; readonly scope: ColumnScope };

function recordLeftOperand(
  op: string,
  leftCol: string | undefined,
  o: AstNode,
  { acc, scope }: Recording
): boolean {
  if (leftCol === undefined) return false;
  if (op === '=') recordEquality(leftCol, o['right'], acc, scope);
  if (op === 'IN') acc.equality.push(leftCol);
  if (!RANGE_OPS.has(op)) return false;
  acc.range.push(leftCol);
  return true;
}

function isNullLiteral(expr: unknown): boolean {
  const node = asNode(expr);
  return node?.['type'] === 'null' || node?.['value'] === null;
}

function recordIsNull(
  op: string,
  leftCol: string | undefined,
  o: AstNode,
  acc: PredAccum
): void {
  if (op !== 'IS' || leftCol === undefined || !isNullLiteral(o['right'])) {
    return;
  }
  if (leftCol === 'deleted_at') acc.partial = 'deleted_at IS NULL';
  else acc.equality.push(leftCol);
}

function recordComparison(
  op: string,
  o: AstNode,
  acc: PredAccum,
  scope: ColumnScope
): void {
  const leftCol = scopedColumn(o['left'], scope);
  const rightCol = scopedColumn(o['right'], scope);
  if (recordLeftOperand(op, leftCol, o, { acc, scope })) return;
  recordIsNull(op, leftCol, o, acc);
  if (rightCol !== undefined && op === '=') {
    recordEquality(rightCol, o['left'], acc, scope);
  }
}

type WhereFrame = {
  readonly node: unknown;
  readonly acc: PredAccum;
  readonly depth: number;
};

function whereChild(node: unknown, acc: PredAccum, depth: number): WhereFrame {
  return { node, acc, depth: depth + 1 };
}

function orChildren(o: AstNode, acc: PredAccum, depth: number): WhereFrame[] {
  const left = emptyPred();
  const right = emptyPred();
  acc.orGroups.push([left, right]);
  return [
    whereChild(o['left'], left, depth),
    whereChild(o['right'], right, depth),
  ];
}

function visitWhereFrame(frame: WhereFrame, scope: ColumnScope): WhereFrame[] {
  assert.ok(frame.depth <= MAX_WALK_DEPTH, 'where walk depth');
  const { acc, depth } = frame;
  const o = asNode(frame.node);
  if (o === undefined) return [];
  if (o['type'] === 'unary_expr') {
    return [whereChild(o['expr'], acc, depth)];
  }
  if (o['type'] !== 'binary_expr') return [];
  const op = String(o['operator'] ?? '').toUpperCase();
  if (op === 'AND') {
    return [
      whereChild(o['left'], acc, depth),
      whereChild(o['right'], acc, depth),
    ];
  }
  if (op === 'OR') return orChildren(o, acc, depth);
  recordComparison(op, o, acc, scope);
  return [];
}

export function walkWhere(
  where: unknown,
  acc: PredAccum,
  scope: ColumnScope
): void {
  walkInOrder(
    [{ node: where, acc, depth: 0 }],
    (frame) => visitWhereFrame(frame, scope),
    MAX_WALK_STEPS,
    'where walk'
  );
}
