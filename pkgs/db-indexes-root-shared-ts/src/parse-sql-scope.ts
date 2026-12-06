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

export function fromRelations(from: unknown): Relation[] {
  if (!Array.isArray(from)) return [];
  const relations: Relation[] = [];
  for (const item of from) {
    const node = asNode(item);
    const table = identifierValue(node?.['table']);
    if (table === undefined) continue;
    relations.push({
      table,
      qualifier: identifierValue(node?.['as']) ?? table,
      on: node?.['on'],
    });
  }
  return relations;
}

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
