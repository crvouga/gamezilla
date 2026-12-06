import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { Parser } from 'node-sql-parser';
import { assertWithinLimit, LIMITS } from './limits';
import type { AstNode, ColumnScope } from './parse-sql-scope';
import {
  asNode,
  fromJoinOns,
  fromRelations,
  identifierValue,
  scopedColumn,
} from './parse-sql-scope';
import { detectSqlAntiPatterns } from './sql-anti-patterns';
import type { AccessPath, ParsedStatement, SqlAntiPattern } from './types';

type Dialect = 'PostgreSQL' | 'Sqlite';

const parser = new Parser();
const MAX_WALK_DEPTH = 64;
const MAX_WALK_STEPS = 262_144;

function walkInOrder<Item>(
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

function rewritePlaceholdersForDialect(sql: string, dialect: Dialect): string {
  if (dialect !== 'PostgreSQL') return sql;
  let n = 0;
  return sql.replace(/\?/g, () => {
    n += 1;
    return `$${String(n)}`;
  });
}

function selectListColumns(columns: unknown, scope: ColumnScope): string[] {
  if (columns === '*') return ['*'];
  if (!Array.isArray(columns)) return [];
  const names: string[] = [];
  for (let i = 0; i < columns.length; i++) {
    const col = asNode(columns[i]);
    if (col === undefined) continue;
    const expr = col['expr'];
    const name = scopedColumn(expr, scope);
    if (name !== undefined) names.push(name);
  }
  return names;
}

function orderByColumns(orderby: unknown, scope: ColumnScope): string[] {
  if (!Array.isArray(orderby)) return [];
  const names: string[] = [];
  for (let i = 0; i < orderby.length; i++) {
    const item = asNode(orderby[i]);
    if (item === undefined) continue;
    const name = scopedColumn(item['expr'], scope);
    if (name !== undefined) names.push(name);
  }
  return names;
}

type FlatPred = {
  readonly equality: readonly string[];
  readonly range: readonly string[];
  readonly partial: string | null;
};

type PredAccum = {
  equality: string[];
  range: string[];
  orGroups: [PredAccum, PredAccum][];
  partial: string | null;
};

const EMPTY_FLAT: FlatPred = { equality: [], range: [], partial: null };

function emptyPred(): PredAccum {
  return { equality: [], range: [], orGroups: [], partial: null };
}

const RANGE_OPS = new Set(['>', '>=', '<', '<=', 'BETWEEN', 'LIKE', 'ILIKE']);

function recordLeftOperand(
  op: string,
  leftCol: string | undefined,
  acc: PredAccum
): boolean {
  if (leftCol === undefined) return false;
  if (op === '=' || op === 'IN') acc.equality.push(leftCol);
  if (!RANGE_OPS.has(op)) return false;
  acc.range.push(leftCol);
  return true;
}

function recordIsNullPartial(
  op: string,
  leftCol: string | undefined,
  o: AstNode,
  acc: PredAccum
): void {
  if (op !== 'IS' || leftCol !== 'deleted_at') return;
  const right = asNode(o['right']);
  if (right?.['type'] === 'null' || right?.['value'] === null) {
    acc.partial = 'deleted_at IS NULL';
  }
}

function recordComparison(
  op: string,
  o: AstNode,
  acc: PredAccum,
  scope: ColumnScope
): void {
  const leftCol = scopedColumn(o['left'], scope);
  const rightCol = scopedColumn(o['right'], scope);
  if (recordLeftOperand(op, leftCol, acc)) return;
  recordIsNullPartial(op, leftCol, o, acc);
  if (rightCol !== undefined && op === '=') acc.equality.push(rightCol);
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

function walkWhere(where: unknown, acc: PredAccum, scope: ColumnScope): void {
  walkInOrder(
    [{ node: where, acc, depth: 0 }],
    (frame) => visitWhereFrame(frame, scope),
    MAX_WALK_STEPS,
    'where walk'
  );
}

function hasAnyPredicate(root: PredAccum): boolean {
  let found = false;
  walkInOrder(
    [root],
    (pred) => {
      if (found) return [];
      if (
        pred.equality.length > 0 ||
        pred.range.length > 0 ||
        pred.partial !== null
      ) {
        found = true;
        return [];
      }
      const next: PredAccum[] = [];
      for (const [left, right] of pred.orGroups) next.push(left, right);
      return next;
    },
    MAX_WALK_STEPS,
    'predicate scan'
  );
  return found;
}

function mergeFlatPred(base: FlatPred, pred: PredAccum): FlatPred {
  return {
    equality:
      pred.equality.length === 0
        ? base.equality
        : [...base.equality, ...pred.equality],
    range:
      pred.range.length === 0 ? base.range : [...base.range, ...pred.range],
    partial: pred.partial ?? base.partial,
  };
}

type ExpandFrame = {
  readonly base: FlatPred;
  readonly queue: readonly PredAccum[];
};

function stepExpandFrame(
  frame: ExpandFrame,
  leaves: FlatPred[]
): ExpandFrame[] {
  const head = frame.queue[0];
  if (head === undefined) {
    leaves.push(frame.base);
    return [];
  }
  const rest = frame.queue.slice(1);
  const merged = mergeFlatPred(frame.base, head);
  const active = head.orGroups.filter(
    ([left, right]) => hasAnyPredicate(left) || hasAnyPredicate(right)
  );
  const first = active[0];
  if (first === undefined) return [{ base: merged, queue: rest }];
  const tail =
    active.length === 1
      ? rest
      : [
          {
            equality: [],
            range: [],
            orGroups: active.slice(1),
            partial: null,
          },
          ...rest,
        ];
  return [
    { base: merged, queue: [first[0], ...tail] },
    { base: merged, queue: [first[1], ...tail] },
  ];
}

function leafPredicates(root: PredAccum): FlatPred[] {
  const leaves: FlatPred[] = [];
  walkInOrder<ExpandFrame>(
    [{ base: EMPTY_FLAT, queue: [root] }],
    (frame) => stepExpandFrame(frame, leaves),
    MAX_WALK_STEPS,
    'or branch walk'
  );
  return leaves;
}

function pathsFromPred(
  table: string,
  pred: PredAccum,
  selectList: readonly string[],
  orderBy: readonly string[]
): AccessPath[] {
  assert.ok(table.length > 0, 'table required');
  return leafPredicates(pred).map((leaf) => ({
    table,
    equality: leaf.equality,
    range: leaf.range,
    orderBy,
    selectList,
    partialPredicate: leaf.partial,
  }));
}

function isSelectNode(node: AstNode): boolean {
  return node['type'] === 'select';
}

type SubqueryFrame = {
  readonly node: unknown;
  readonly depth: number;
};

function visitSubqueryFrame(
  frame: SubqueryFrame,
  out: AstNode[]
): SubqueryFrame[] {
  assert.ok(frame.depth <= MAX_WALK_DEPTH, 'subquery walk depth');
  const { node, depth } = frame;
  if (node === null || node === undefined) return [];
  if (Array.isArray(node)) {
    const items: readonly unknown[] = node;
    return items.map((item) => ({ node: item, depth: depth + 1 }));
  }
  const o = asNode(node);
  if (o === undefined) return [];
  if (isSelectNode(o) && depth > 0) out.push(o);
  return Object.keys(o).map((key) => ({ node: o[key], depth: depth + 1 }));
}

function collectSelectSubqueries(node: unknown, out: AstNode[]): void {
  walkInOrder(
    [{ node, depth: 0 }],
    (frame) => visitSubqueryFrame(frame, out),
    MAX_WALK_STEPS,
    'subquery walk'
  );
}

function addCteNames(withClause: unknown, names: Set<string>): void {
  if (!Array.isArray(withClause)) return;
  for (const entry of withClause) {
    const cteName = identifierValue(asNode(entry)?.['name']);
    if (cteName !== undefined) names.add(cteName);
  }
}

function collectCteNames(nodes: readonly AstNode[]): ReadonlySet<string> {
  const names = new Set<string>();
  for (const node of nodes) addCteNames(node['with'], names);
  return names;
}

function pathsFromSelectRoot(
  root: AstNode,
  cteNames: ReadonlySet<string>
): {
  readonly tables: string[];
  readonly paths: AccessPath[];
} {
  const relations = fromRelations(root['from']);
  const joinOns = fromJoinOns(root['from']);
  const paths: AccessPath[] = [];
  for (const relation of relations) {
    if (cteNames.has(relation.table)) continue;
    const scope = { relation, relations };
    const selectList = selectListColumns(root['columns'], scope);
    const orderBy = orderByColumns(root['orderby'], scope);
    const pred = emptyPred();
    walkWhere(root['where'], pred, scope);
    for (const onClause of joinOns) walkWhere(onClause, pred, scope);
    paths.push(...pathsFromPred(relation.table, pred, selectList, orderBy));
  }
  return {
    tables: relations
      .map((relation) => relation.table)
      .filter((table) => !cteNames.has(table)),
    paths,
  };
}

function collectStatementTables(root: AstNode): {
  readonly allTables: Set<string>;
  readonly allPaths: AccessPath[];
  readonly antiPatterns: SqlAntiPattern[];
} {
  const allTables = new Set<string>();
  const allPaths: AccessPath[] = [];
  const subselects: AstNode[] = [];
  collectSelectSubqueries(root, subselects);
  assertWithinLimit(
    subselects.length + 1,
    LIMITS.maxTablesPerStatement * 2,
    'select nodes'
  );
  const allSelects = [root, ...subselects];
  const cteNames = collectCteNames(allSelects);
  const absorb = (part: {
    readonly tables: readonly string[];
    readonly paths: readonly AccessPath[];
  }): void => {
    for (const table of part.tables) allTables.add(table);
    for (const path of part.paths) allPaths.push(path);
  };
  absorb(pathsFromSelectRoot(root, cteNames));
  for (const subselect of subselects) {
    absorb(pathsFromSelectRoot(subselect, cteNames));
  }
  return {
    allTables,
    allPaths,
    antiPatterns: detectSqlAntiPatterns(allSelects),
  };
}

function astifyRoot(sql: string, dialect: Dialect): AstNode | undefined {
  const forAst = rewritePlaceholdersForDialect(sql, dialect);
  const ast = parser.astify(forAst, { database: dialect });
  const stmts = Array.isArray(ast) ? ast : [ast];
  assert.ok(stmts.length >= 1, 'at least one statement');
  return asNode(stmts[0]);
}

function parseSelectStatement(sql: string, dialect: Dialect): ParsedStatement {
  const root = astifyRoot(sql, dialect);
  if (root === undefined || root['type'] !== 'select') {
    return {
      ok: false,
      reason: 'not a select',
      tables: [],
      paths: [],
    };
  }
  const { allTables, allPaths, antiPatterns } = collectStatementTables(root);
  const tableList = [...allTables];
  assertWithinLimit(
    tableList.length,
    LIMITS.maxTablesPerStatement,
    'parsed tables'
  );
  if (tableList.length === 0 || allPaths.length === 0) {
    return {
      ok: false,
      reason: 'no from table',
      tables: tableList,
      paths: [],
    };
  }
  assertWithinLimit(
    allPaths.length,
    LIMITS.maxCandidatesPerStatement,
    'access paths'
  );
  return {
    ok: true,
    tables: tableList,
    paths: allPaths,
    antiPatterns,
  };
}

export function parseWithNodeSqlParser(
  sql: string,
  dialect: Dialect
): ParsedStatement {
  assert.ok(sql.length > 0, 'sql required');
  try {
    return parseSelectStatement(sql, dialect);
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'parse error',
      tables: [],
      paths: [],
    };
  }
}
