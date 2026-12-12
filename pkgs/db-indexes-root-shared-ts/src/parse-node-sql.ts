import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { Parser } from 'node-sql-parser';
import { assertWithinLimit, LIMITS } from './limits';
import type {
  AstNode,
  ColumnScope,
  FlatPred,
  PredAccum,
  Relation,
} from './parse-sql-scope';
import {
  asNode,
  detectSqlAntiPatterns,
  emptyPred,
  fromJoinOns,
  identifierValue,
  MAX_WALK_DEPTH,
  MAX_WALK_STEPS,
  scopedColumn,
  walkInOrder,
  walkWhere,
} from './parse-sql-scope';
import type { AccessPath, ParsedStatement, SqlAntiPattern } from './types';

type Dialect = 'PostgreSQL' | 'Sqlite';

function fromRelations(from: unknown): Relation[] {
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

const EMPTY_FLAT: FlatPred = {
  equality: [],
  joinEquality: [],
  pkJoinEquality: [],
  range: [],
  partial: null,
};

function hasAnyPredicate(root: PredAccum): boolean {
  let found = false;
  walkInOrder(
    [root],
    (pred) => {
      if (found) return [];
      if (
        pred.equality.length > 0 ||
        pred.joinEquality.length > 0 ||
        pred.pkJoinEquality.length > 0 ||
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
    joinEquality:
      pred.joinEquality.length === 0
        ? base.joinEquality
        : [...base.joinEquality, ...pred.joinEquality],
    pkJoinEquality:
      pred.pkJoinEquality.length === 0
        ? base.pkJoinEquality
        : [...base.pkJoinEquality, ...pred.pkJoinEquality],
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
            joinEquality: [],
            pkJoinEquality: [],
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

const parser = new Parser();

function sqlForAst(sql: string, dialect: Dialect): string {
  const placed =
    dialect === 'Sqlite'
      ? sql.replace(/(\b(?:ASC|DESC))\s+NULLS\s+(?:FIRST|LAST)\b/gi, '$1')
      : sql;
  if (dialect !== 'PostgreSQL') return placed;
  let n = 0;
  return placed.replace(/\?/g, () => {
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

function accessPath(
  table: string,
  leaf: FlatPred,
  equality: readonly string[],
  shape: {
    readonly selectList: readonly string[];
    readonly orderBy: readonly string[];
  }
): AccessPath {
  return {
    table,
    equality,
    range: leaf.range,
    orderBy: shape.orderBy,
    selectList: shape.selectList,
    partialPredicate: leaf.partial,
  };
}

function leafPaths(
  table: string,
  leaf: FlatPred,
  shape: {
    readonly selectList: readonly string[];
    readonly orderBy: readonly string[];
  },
  drives: boolean
): AccessPath[] {
  const probe = [...leaf.joinEquality, ...leaf.pkJoinEquality];
  const filtered = leaf.equality.length > 0 || leaf.range.length > 0;
  const ordered =
    drives && filtered && shape.orderBy.length > 0 && probe.length > 0;
  if (!ordered) {
    return [accessPath(table, leaf, [...leaf.equality, ...probe], shape)];
  }
  const driving = accessPath(table, leaf, leaf.equality, shape);
  if (leaf.joinEquality.length === 0) return [driving];
  const probed = accessPath(
    table,
    leaf,
    [...leaf.equality, ...leaf.joinEquality],
    shape
  );
  return [probed, driving];
}

function pathsFromPred(
  table: string,
  pred: PredAccum,
  shape: {
    readonly selectList: readonly string[];
    readonly orderBy: readonly string[];
  },
  drives: boolean
): AccessPath[] {
  assert.ok(table.length > 0, 'table required');
  return leafPredicates(pred).flatMap((leaf) =>
    leafPaths(table, leaf, shape, drives)
  );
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

function hasOwnFilter(pred: PredAccum): boolean {
  const leaves = leafPredicates(pred);
  return (
    leaves.length > 0 &&
    leaves.every((leaf) => leaf.equality.length > 0 || leaf.range.length > 0)
  );
}

function hasDerivedSource(from: unknown): boolean {
  if (!Array.isArray(from)) return false;
  return from.some(
    (item) => identifierValue(asNode(item)?.['table']) === undefined
  );
}

function unfilteredScan(
  root: AstNode,
  relations: readonly Relation[],
  cteNames: ReadonlySet<string>,
  filtered: boolean
): SqlAntiPattern | null {
  const base = relations.filter((relation) => !cteNames.has(relation.table));
  const bounded =
    base.length < relations.length || hasDerivedSource(root['from']);
  if (filtered || bounded || base.length < 2) return null;
  return {
    reason: 'unfiltered_scan',
    detail: `no constant filter on any of (${base.map((r) => r.table).join(', ')}); every row is read`,
  };
}

function pathsFromSelectRoot(
  root: AstNode,
  cteNames: ReadonlySet<string>
): {
  readonly tables: string[];
  readonly paths: AccessPath[];
  readonly antiPattern: SqlAntiPattern | null;
} {
  const relations = fromRelations(root['from']);
  const joinOns = fromJoinOns(root['from']);
  const paths: AccessPath[] = [];
  const driver = relations[0];
  let filtered = false;
  for (const relation of relations) {
    if (cteNames.has(relation.table)) continue;
    const scope = { relation, relations };
    const selectList = selectListColumns(root['columns'], scope);
    const orderBy = orderByColumns(root['orderby'], scope);
    const pred = emptyPred();
    walkWhere(root['where'], pred, scope);
    for (const onClause of joinOns) walkWhere(onClause, pred, scope);
    filtered = filtered || hasOwnFilter(pred);
    paths.push(
      ...pathsFromPred(
        relation.table,
        pred,
        { selectList, orderBy },
        relation === driver
      )
    );
  }
  return {
    tables: relations
      .map((relation) => relation.table)
      .filter((table) => !cteNames.has(table)),
    paths,
    antiPattern: unfilteredScan(root, relations, cteNames, filtered),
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
  const scans: SqlAntiPattern[] = [];
  const absorb = (part: ReturnType<typeof pathsFromSelectRoot>): void => {
    for (const table of part.tables) allTables.add(table);
    for (const path of part.paths) allPaths.push(path);
    if (part.antiPattern !== null) scans.push(part.antiPattern);
  };
  absorb(pathsFromSelectRoot(root, cteNames));
  for (const subselect of subselects) {
    absorb(pathsFromSelectRoot(subselect, cteNames));
  }
  return {
    allTables,
    allPaths,
    antiPatterns: [...detectSqlAntiPatterns(allSelects), ...scans],
  };
}

function astifyRoot(sql: string, dialect: Dialect): AstNode | undefined {
  const forAst = sqlForAst(sql, dialect);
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
