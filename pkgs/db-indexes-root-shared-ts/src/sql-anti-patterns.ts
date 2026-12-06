import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { AstNode } from './parse-sql-scope';
import { asNode, fromJoinOns, identifierValue } from './parse-sql-scope';
import type { SqlAntiPattern } from './types';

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
