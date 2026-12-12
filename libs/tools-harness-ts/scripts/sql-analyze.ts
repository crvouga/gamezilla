import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REPO_ROOT } from './lint-package-inputs';
import {
  AGNOSTIC_SQL_BANS,
  NONDETERMINISTIC_SQL_BANS,
} from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import { isFixtureSqlPath } from './sql-boundary';
import type { SqlCatalog, SqlTable } from './sql-catalog';
import type { SqlStatement } from './sql-resolve';

export const SQL_ANALYZER_VERSION = '2';

export type SqlDiagnostic = {
  readonly path: string;
  readonly line: number;
  readonly rule: string;
  readonly detail: string;
};

type Node = Record<string, unknown>;

type Columns = ReadonlyMap<string, string>;

type CteShape = {
  readonly columns: Columns | null;
  readonly uniqueKeys: readonly (readonly string[])[];
};

type Rel = {
  readonly alias: string;
  readonly columns: Columns | null;
  readonly retired: ReadonlySet<string>;
  readonly uniqueKeys: readonly (readonly string[])[];
};

type Scope = {
  readonly local: readonly Rel[];
  readonly outer: readonly Rel[];
};

type Ctx = {
  readonly statement: SqlStatement;
  readonly catalog: ReadonlyMap<string, SqlTable>;
  readonly ctes: ReadonlyMap<string, CteShape>;
  readonly report: Report;
  readonly engine: boolean;
  readonly fixture: boolean;
};

const FUNCTIONS = new Set([
  'count',
  'sum',
  'min',
  'max',
  'avg',
  'total',
  'coalesce',
  'nullif',
  'cast',
  'lower',
  'upper',
  'length',
  'char_length',
  'substr',
  'substring',
  'trim',
  'ltrim',
  'rtrim',
  'replace',
  'abs',
  'round',
  'typeof',
  'iif',
  'instr',
  'json_extract',
  'exists',
]);

const require = createRequire(
  join(REPO_ROOT, 'pkgs/db-indexes-root-shared-ts/package.json')
);

type SqlParser = {
  astify: (sql: string, options: { database: string }) => unknown;
};

let parser: SqlParser | null = null;
const parsed = new Map<string, { readonly pg: Node[] | null; readonly pgError: string | null }>();
let parseCount = 0;

export function resetSqlAnalysisCache(): void {
  parsed.clear();
  parseCount = 0;
}

export function sqlParseCount(): number {
  return parseCount;
}

function sqlParser(): SqlParser {
  if (parser !== null) return parser;
  const loaded = require('node-sql-parser') as { Parser: new () => SqlParser };
  parser = new loaded.Parser();
  return parser;
}

class Report {
  readonly items: SqlDiagnostic[] = [];
  private readonly seen = new Set<string>();

  constructor(private readonly statement: SqlStatement) {}

  add(rule: string, detail: string): void {
    if (this.items.length >= 24) return;
    const key = `${rule}\n${detail}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.items.push({
      path: this.statement.path,
      line: this.statement.line,
      rule,
      detail,
    });
  }
}

function isNode(value: unknown): value is Node {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function identOf(value: unknown): string | null {
  if (typeof value === 'string') return value.toLowerCase();
  if (!isNode(value)) return null;
  const expr = value.expr;
  if (isNode(expr) && typeof expr.value === 'string') return expr.value.toLowerCase();
  if (typeof value.value === 'string') return value.value.toLowerCase();
  return null;
}

function columnRef(node: Node): { table: string | null; name: string } | null {
  if (node.type !== 'column_ref') return null;
  const name = identOf(node.column);
  if (name === null) return null;
  return { table: identOf(node.table), name };
}

function functionName(node: Node): string | null {
  if (typeof node.name === 'string') return node.name.toLowerCase();
  if (!isNode(node.name)) return null;
  const parts = node.name.name;
  if (!Array.isArray(parts) || parts.length === 0) return null;
  return identOf(parts[parts.length - 1]);
}

function catalogIndex(catalog: SqlCatalog): Map<string, SqlTable> {
  const tables = new Map<string, SqlTable>();
  for (const [name, table] of catalog.tables) tables.set(name.toLowerCase(), table);
  return tables;
}

function tableColumns(table: SqlTable): Map<string, string> {
  const columns = new Map<string, string>();
  for (const [name, type] of table.columns) columns.set(name.toLowerCase(), type);
  return columns;
}

function retiredNames(table: SqlTable): Set<string> {
  return new Set([...table.retired.keys()].map((name) => name.toLowerCase()));
}

function lowerKeys(keys: readonly (readonly string[])[]): string[][] {
  return keys.map((key) => key.map((column) => column.toLowerCase()));
}

function snippet(sql: string): string {
  const text = sql.replace(/\s+/g, ' ').trim();
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

function placeholdersToDollars(sql: string): string {
  let out = '';
  let index = 0;
  let param = 1;
  while (index < sql.length) {
    const char = sql[index] ?? '';
    const next = sql[index + 1] ?? '';
    if (char === '-' && next === '-') {
      const end = sql.indexOf('\n', index);
      const stop = end < 0 ? sql.length : end;
      out += sql.slice(index, stop);
      index = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = sql.indexOf('*/', index + 2);
      const stop = end < 0 ? sql.length : end + 2;
      out += sql.slice(index, stop);
      index = stop;
      continue;
    }
    if (char === "'" || char === '"') {
      let cursor = index + 1;
      while (cursor < sql.length) {
        if (sql[cursor] === char && sql[cursor + 1] === char) {
          cursor += 2;
          continue;
        }
        if (sql[cursor] === char) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      out += sql.slice(index, cursor);
      index = cursor;
      continue;
    }
    if (char === '?') {
      out += `$${String(param)}`;
      param += 1;
      index += 1;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

function parseError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, ' ').slice(0, 180);
}

function parseCached(sql: string, _engine: boolean): {
  readonly pg: Node[] | null;
  readonly pgError: string | null;
} {
  const hit = parsed.get(sql);
  if (hit !== undefined) return hit;
  parseCount += 1;
  const engineParser = sqlParser();
  let pg: Node[] | null = null;
  let pgError: string | null = null;
  try {
    pg = normalize(engineParser.astify(placeholdersToDollars(sql), { database: 'postgresql' }));
  } catch (error) {
    pgError = parseError(error);
  }
  // node-sql-parser's SQLite dialect rejects portable ON CONFLICT and some aliases.
  // Real engine agreement is checked by the differential harness, not by that dialect.
  const result = { pg, pgError };
  parsed.set(sql, result);
  return result;
}

function normalize(ast: unknown): Node[] {
  if (Array.isArray(ast)) return ast.filter(isNode);
  return isNode(ast) ? [ast] : [];
}

function textBans(sql: string, ctx: Ctx): void {
  if (/\b(?:from|join|into|update|table)\s+\?/i.test(sql)) {
    ctx.report.add(
      'sql-dynamic-ident',
      'A bound value stands where a table name belongs. Fix: interpolate ident() of a static name. Values cannot become identifiers.'
    );
  }
  for (const ban of NONDETERMINISTIC_SQL_BANS) {
    if (ban.re.test(sql)) {
      ctx.report.add(
        'sql-nondeterministic',
        `${ban.kind} is not deterministic. Fix: pass the value from the application instead of asking the database for it.`
      );
    }
  }
  if (ctx.engine) return;
  for (const ban of AGNOSTIC_SQL_BANS) {
    if (ban.re.test(sql)) {
      ctx.report.add(
        'sql-engine-dialect',
        `${ban.kind} is not in the shared SQLite and Postgres subset. Fix: use the portable spelling, or move this statement into an engine-boundary file.`
      );
    }
  }
  if (/\bon\s+conflict\s+do\b/i.test(sql) && !/\bon\s+conflict\s*\(/i.test(sql)) {
    ctx.report.add(
      'sql-unsupported',
      'ON CONFLICT without a column list infers a different target on SQLite and Postgres. Fix: write ON CONFLICT (id) or the real unique columns.'
    );
  }
}

export function analyzeSqlStatements(
  statements: readonly SqlStatement[],
  catalog: SqlCatalog
): SqlDiagnostic[] {
  const tables = catalogIndex(catalog);
  const diagnostics: SqlDiagnostic[] = [];
  for (const statement of statements) {
    const report = new Report(statement);
    const ctx: Ctx = {
      statement,
      catalog: tables,
      ctes: new Map(),
      report,
      engine: statement.engine,
      fixture: isFixtureSqlPath(statement.path),
    };
    textBans(statement.sql, ctx);
    const parsedSql = parseCached(statement.sql, statement.engine);
    if (parsedSql.pgError !== null || parsedSql.pg === null) {
      report.add(
        'sql-parse',
        `PostgreSQL parser rejected this statement (${parsedSql.pgError ?? 'empty ast'}). Fix: rewrite it in the portable subset. Statement: ${snippet(statement.sql)}`
      );
      diagnostics.push(...report.items);
      continue;
    }
    if (parsedSql.pg.length > 1) {
      report.add(
        'sql-multi-statement',
        'One sql template contains more than one statement. Fix: run each statement through its own sql tag.'
      );
    }
    for (const ast of parsedSql.pg) analyzeAst(ast, ctx);
    diagnostics.push(...report.items);
  }
  return dedupeDiagnostics(diagnostics);
}

function dedupeDiagnostics(items: readonly SqlDiagnostic[]): SqlDiagnostic[] {
  const seen = new Set<string>();
  const unique: SqlDiagnostic[] = [];
  for (const item of items) {
    const key = `${item.path}:${String(item.line)}:${item.rule}:${item.detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

function analyzeAst(ast: Node, ctx: Ctx): void {
  const type = typeof ast.type === 'string' ? ast.type.toLowerCase() : '';
  if (type === 'select') {
    analyzeSelect(ast, ctx, []);
    return;
  }
  if (type === 'insert' || type === 'update' || type === 'delete' || type === 'replace') {
    analyzeMutation(ast, ctx);
    return;
  }
  if (!ctx.engine) {
    ctx.report.add(
      'sql-unsupported',
      `Statement type ${type === '' ? 'unknown' : type} is outside the portable subset. Fix: use SELECT, INSERT, UPDATE, or DELETE, or move this statement into an engine-boundary file.`
    );
  }
}

function analyzeMutation(ast: Node, ctx: Ctx): void {
  const relations: Rel[] = [];
  for (const item of [...fromItems(ast.table), ...fromItems(ast.from)]) {
    const relation = relationFromItem(item, ctx, []);
    if (relation !== null) relations.push(relation);
  }
  const scope = { local: relations, outer: [] as Rel[] };
  if (Array.isArray(ast.columns)) {
    for (const column of ast.columns) {
      const name = identOf(column);
      if (name !== null && relations[0] !== undefined) checkColumnName(relations[0], name, null, ctx);
    }
  }
  walkExpr(ast.set, scope, ctx);
  walkExpr(ast.values, scope, ctx);
  walkExpr(ast.where, scope, ctx);
  walkExpr(ast.returning, scope, ctx);
}

function analyzeSelect(
  select: Node,
  ctx: Ctx,
  outer: readonly Rel[],
  chainRoot = true
): Rel[] {
  const ctes = new Map(ctx.ctes);
  for (const entry of asArray(select.with)) {
    if (!isNode(entry) || !isNode(entry.stmt)) continue;
    const name = identOf(entry.name);
    if (name === null) continue;
    const nested: Ctx = { ...ctx, ctes };
    const inner = analyzeSelect(entry.stmt, nested, outer);
    ctes.set(name, {
      columns: projection(entry.stmt, inner),
      uniqueKeys: projectedKeys(entry.stmt, inner, nested, outer),
    });
  }
  const localCtx: Ctx = { ...ctx, ctes };
  const relations = relationsFrom(select, localCtx, outer);
  checkJoins(select, localCtx);
  checkLimit(select, relations, localCtx);
  checkDistinct(select, relations, localCtx);
  checkGroup(select, relations, localCtx);
  if (chainRoot) checkUnion(select, relations, localCtx);
  const scope = { local: relations, outer };
  walkExpr(select.columns, scope, localCtx);
  walkExpr(select.where, scope, localCtx);
  walkExpr(select.groupby, scope, localCtx);
  walkExpr(select.having, scope, localCtx);
  walkExpr(select.orderby, scope, localCtx);
  for (const item of fromItems(select.from)) walkExpr(item.on, scope, localCtx);
  if (isNode(select._next)) analyzeSelect(select._next, localCtx, outer, false);
  return relations;
}

function relationsFrom(select: Node, ctx: Ctx, outer: readonly Rel[]): Rel[] {
  const relations: Rel[] = [];
  for (const item of fromItems(select.from)) {
    const relation = relationFromItem(item, ctx, outer);
    if (relation !== null) relations.push(relation);
  }
  return relations;
}

function relationFromItem(item: Node, ctx: Ctx, outer: readonly Rel[]): Rel | null {
  const aliasOf = typeof item.as === 'string' && item.as !== '' ? item.as.toLowerCase() : null;
  if (isNode(item.expr) && item.expr.type === 'select') {
    const inner = analyzeSelect(item.expr, ctx, outer);
    return {
      alias: aliasOf ?? 'subquery',
      columns: projection(item.expr, inner),
      retired: new Set(),
      uniqueKeys: [],
    };
  }
  const table = tableName(item);
  if (table === null) {
    return { alias: aliasOf ?? 'source', columns: null, retired: new Set(), uniqueKeys: [] };
  }
  const cte = ctx.ctes.get(table);
  if (cte !== undefined) {
    return {
      alias: aliasOf ?? table,
      columns: cte.columns,
      retired: new Set(),
      uniqueKeys: cte.uniqueKeys,
    };
  }
  const known = ctx.catalog.get(table);
  if (known === undefined) {
    if (!ctx.engine && !ctx.fixture) {
      ctx.report.add(
        'sql-unknown-table',
        `Table ${table} is not in the authoritative schema. Fix: use a defineTable name, or add the table to the schema before querying it.`
      );
    }
    return { alias: aliasOf ?? table, columns: null, retired: new Set(), uniqueKeys: [] };
  }
  return {
    alias: aliasOf ?? table,
    columns: tableColumns(known),
    retired: retiredNames(known),
    uniqueKeys: lowerKeys(known.uniqueKeys),
  };
}

function tableName(item: Node): string | null {
  if (typeof item.table !== 'string') return null;
  const name = item.table.toLowerCase();
  const db = typeof item.db === 'string' ? item.db.toLowerCase() : null;
  if (db === 'public') return name;
  return name.startsWith('public.') ? name.slice('public.'.length) : name;
}

function fromItems(value: unknown): Node[] {
  return asArray(value).filter(isNode);
}

function projectedKeys(
  select: Node,
  relations: readonly Rel[],
  ctx: Ctx,
  outer: readonly Rel[]
): readonly (readonly string[])[] {
  const own = directKeys(select, relations);
  if (!isNode(select._next) || String(select.set_op).toLowerCase() !== 'union') return own;
  const right = projectedKeys(select._next, relationsFrom(select._next, ctx, outer), ctx, outer);
  return own.filter((key) => right.some((other) => sameKey(key, other)));
}

function directKeys(select: Node, relations: readonly Rel[]): readonly (readonly string[])[] {
  const relation = relations.length === 1 ? relations[0] : undefined;
  if (relation === undefined) return [];
  const columns = asArray(select.columns);
  if (columns.length === 1 && isStar(columns[0])) return relation.uniqueKeys;
  const outputOf = new Map<string, string>();
  for (const column of columns) {
    const expr = isNode(column) && isNode(column.expr) ? column.expr : column;
    const ref = isNode(expr) ? columnRef(expr) : null;
    const output = selectItemName(column);
    if (ref === null || output === null) continue;
    outputOf.set(ref.name, output);
  }
  const keys: (readonly string[])[] = [];
  for (const key of relation.uniqueKeys) {
    if (!key.every((column) => outputOf.has(column))) continue;
    keys.push(key.map((column) => outputOf.get(column) ?? column));
  }
  return keys;
}

function sameKey(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((column, index) => column === right[index]);
}

function projection(select: Node, relations: readonly Rel[]): Columns | null {
  const columns = asArray(select.columns);
  if (columns.length === 1 && isStar(columns[0])) {
    const only = relations.length === 1 ? relations[0] : undefined;
    return only?.columns ?? null;
  }
  const projected = new Map<string, string>();
  for (const column of columns) {
    if (isStar(column)) return null;
    const name = selectItemName(column);
    if (name === null) return null;
    projected.set(name, 'unknown');
  }
  return projected;
}

function isStar(value: unknown): boolean {
  if (!isNode(value)) return false;
  const expr = isNode(value.expr) ? value.expr : value;
  const ref = columnRef(expr);
  return ref?.name === '*';
}

function selectItemName(value: unknown): string | null {
  if (!isNode(value)) return null;
  if (typeof value.as === 'string' && value.as !== '') return value.as.toLowerCase();
  const expr = isNode(value.expr) ? value.expr : value;
  const ref = columnRef(expr);
  if (ref !== null && ref.name !== '*') return ref.name;
  return null;
}

function checkJoins(select: Node, ctx: Ctx): void {
  const items = fromItems(select.from);
  if (items.length < 2) return;
  for (let index = 1; index < items.length; index += 1) {
    const item = items[index];
    if (item === undefined) continue;
    const join = typeof item.join === 'string' ? item.join : '';
    if (join === '') {
      if (!crossEquality(select.where)) {
        ctx.report.add(
          'sql-cartesian',
          'Comma FROM has no equality between the tables. Fix: write an explicit JOIN ... ON, or add a predicate that equates a column from each side.'
        );
      }
      continue;
    }
    if (/cross/i.test(join)) continue;
    if (item.on == null && item.using == null) {
      ctx.report.add(
        'sql-missing-join',
        `${join} has no ON or USING predicate. Fix: add ON with the key equality, or write CROSS JOIN when a product is intentional.`
      );
    }
  }
}

function crossEquality(where: unknown): boolean {
  let found = false;
  walkNodes(where, (node) => {
    if (node.type !== 'binary_expr' || node.operator !== '=') return true;
    const left = isNode(node.left) ? columnRef(node.left) : null;
    const right = isNode(node.right) ? columnRef(node.right) : null;
    if (left !== null && right !== null && left.table !== null && right.table !== null && left.table !== right.table)
      found = true;
    return true;
  });
  return found;
}

function checkLimit(select: Node, relations: readonly Rel[], ctx: Ctx): void {
  if (ctx.engine || !hasLimit(select)) return;
  if (constantProjection(select)) return;
  if (ctx.fixture && relations.some((relation) => relation.columns === null)) return;
  const bounds = new Set<string>();
  collectBounds(select.where, bounds);
  const ordered = new Set<string>();
  for (const item of asArray(select.orderby)) {
    if (!isNode(item)) continue;
    const expr = isNode(item.expr) ? item.expr : item;
    const ref = columnRef(expr);
    if (ref === null) continue;
    ordered.add(ref.table === null ? ref.name : `${ref.table}.${ref.name}`);
    ordered.add(ref.name);
  }
  const keyed = relations.filter((relation) => relation.uniqueKeys.length > 0);
  if (keyed.length === 0 || keyed.length !== relations.length) {
    ctx.report.add(
      'sql-unordered-limit',
      'LIMIT without a total order can return a different row on each engine. Fix: ORDER BY the primary key, usually id, or equality-match every column of a unique key.'
    );
    return;
  }
  const total = keyed.every((relation) =>
    relation.uniqueKeys.some((key) =>
      key.every((column) => {
        const qualified = `${relation.alias}.${column}`;
        return (
          bounds.has(qualified) ||
          bounds.has(column) ||
          ordered.has(qualified) ||
          ordered.has(column)
        );
      })
    )
  );
  if (!total) {
    ctx.report.add(
      'sql-unordered-limit',
      'LIMIT is not tied to a unique key, so the chosen rows are not stable. Fix: ORDER BY id, or filter with equality on every column of a unique index.'
    );
  }
}

function constantProjection(select: Node): boolean {
  const columns = asArray(select.columns);
  if (columns.length === 0) return false;
  return columns.every((column) => {
    const expr = isNode(column) && isNode(column.expr) ? column.expr : column;
    if (!isNode(expr)) return false;
    return (
      expr.type === 'number' ||
      expr.type === 'single_quote_string' ||
      expr.type === 'bool' ||
      expr.type === 'null'
    );
  });
}

function hasLimit(select: Node): boolean {
  if (!isNode(select.limit)) return false;
  return asArray(select.limit.value).length > 0;
}

function collectBounds(expr: unknown, bounds: Set<string>): void {
  if (!isNode(expr)) return;
  if (expr.type === 'binary_expr' && String(expr.operator).toUpperCase() === 'AND') {
    collectBounds(expr.left, bounds);
    collectBounds(expr.right, bounds);
    return;
  }
  if (expr.type === 'binary_expr' && String(expr.operator).toUpperCase() === 'OR') return;
  if (expr.type !== 'binary_expr') return;
  const operator = String(expr.operator).toUpperCase();
  if (operator !== '=' && operator !== 'IS') return;
  const left = isNode(expr.left) ? expr.left : null;
  const right = isNode(expr.right) ? expr.right : null;
  if (left === null || right === null) return;
  const column = columnRef(left) ?? columnRef(right);
  const other = columnRef(left) !== null ? right : left;
  if (column === null || column.name === '*') return;
  if (columnRef(other) !== null) return;
  if (operator === 'IS' && other.type !== 'null') return;
  bounds.add(column.table === null ? column.name : `${column.table}.${column.name}`);
  bounds.add(column.name);
}

function checkDistinct(select: Node, relations: readonly Rel[], ctx: Ctx): void {
  if (ctx.engine) return;
  if (!isNode(select.distinct) || select.distinct.type !== 'DISTINCT') return;
  if (relations.length !== 1) return;
  const relation = relations[0];
  if (relation === undefined) return;
  if (!relation.uniqueKeys.some((key) => key.length === 1 && key[0] === 'id')) return;
  const names = new Set<string>();
  for (const column of asArray(select.columns)) {
    if (!isNode(column)) continue;
    const expr = isNode(column.expr) ? column.expr : column;
    const ref = columnRef(expr);
    if (ref !== null) names.add(ref.name);
  }
  if (names.has('id')) {
    ctx.report.add(
      'sql-redundant-distinct',
      'DISTINCT is redundant because id is a primary key of the only table. Fix: remove DISTINCT.'
    );
  }
}

function checkGroup(select: Node, _relations: readonly Rel[], ctx: Ctx): void {
  const grouped = groupNames(select.groupby);
  const bare: string[] = [];
  let aggregate = false;
  let unproven = false;
  for (const column of asArray(select.columns)) {
    if (isStar(column) && grouped !== null) {
      unproven = true;
      continue;
    }
    inspectSelectItem(column, false, bare, () => {
      aggregate = true;
    }, () => {
      unproven = true;
    });
  }
  if (grouped === null) {
    if (aggregate && bare.length > 0) {
      ctx.report.add(
        'sql-group-by',
        `Selected column ${bare[0] ?? 'value'} is not aggregated. Fix: wrap it in an aggregate or add it to GROUP BY.`
      );
    }
    return;
  }
  for (const name of bare) {
    if (!grouped.has(name)) {
      ctx.report.add(
        'sql-group-by',
        `Selected column ${name} is not in GROUP BY. Fix: add ${name} to GROUP BY or wrap it in an aggregate. Functional dependency is not portable.`
      );
    }
  }
  if (unproven) {
    ctx.report.add(
      'sql-group-unproven',
      'GROUP BY could not be checked for every selected expression. Fix: select plain columns or aggregates, and list every bare column in GROUP BY.'
    );
  }
}

function groupNames(groupby: unknown): Set<string> | null {
  if (groupby == null) return null;
  const columns = isNode(groupby) && Array.isArray(groupby.columns) ? groupby.columns : asArray(groupby);
  const names = new Set<string>();
  for (const column of columns) {
    if (!isNode(column)) continue;
    const ref = columnRef(column);
    if (ref !== null) names.add(ref.name);
  }
  return names;
}

function inspectSelectItem(
  value: unknown,
  inAggregate: boolean,
  bare: string[],
  onAggregate: () => void,
  onUnproven: () => void
): void {
  if (!isNode(value) && !Array.isArray(value)) return;
  if (Array.isArray(value)) {
    for (const item of value) inspectSelectItem(item, inAggregate, bare, onAggregate, onUnproven);
    return;
  }
  if (value.type === 'select') return;
  if (value.type === 'aggr_func') {
    onAggregate();
    inspectSelectItem(value.args, true, bare, onAggregate, onUnproven);
    return;
  }
  const ref = columnRef(value);
  if (ref !== null) {
    if (!inAggregate && ref.name !== '*') bare.push(ref.name);
    return;
  }
  if (
    value.type === 'number' ||
    value.type === 'single_quote_string' ||
    value.type === 'double_quote_string' ||
    value.type === 'null' ||
    value.type === 'bool' ||
    value.type === 'star'
  ) {
    return;
  }
  const named = functionName(value);
  if (value.type === 'function' && named !== null && FUNCTIONS.has(named)) {
    inspectSelectItem(value.args, inAggregate, bare, onAggregate, onUnproven);
    return;
  }
  if (value.type === 'expr' || value.type === 'binary_expr' || value.type === 'unary_expr' || value.type === 'cast') {
    for (const child of Object.values(value)) {
      inspectSelectItem(child, inAggregate, bare, onAggregate, onUnproven);
    }
    return;
  }
  if (value.type === 'function') onUnproven();
}

function checkUnion(select: Node, relations: readonly Rel[], ctx: Ctx): void {
  if (ctx.engine) return;
  const op = typeof select.set_op === 'string' ? select.set_op.toLowerCase() : '';
  if (op === '' || !isNode(select._next) || isNode(select._next._next)) return;
  const right = select._next;
  if (!simpleSelect(select) || !simpleSelect(right)) return;
  const leftTable = singleTable(select);
  const rightTable = singleTable(right);
  if (leftTable === null || leftTable !== rightTable) return;
  if (!sameProjection(select, right)) return;
  if (op === 'union') {
    if (!uniqueProjection(select, relations)) return;
    ctx.report.add(
      'sql-union-or',
      `UNION of ${leftTable} with itself is redundant because the selected columns include a unique key. Fix: combine the predicates with OR in one SELECT.`
    );
    return;
  }
  if (op === 'union all' && disjoint(select.where, right.where)) {
    ctx.report.add(
      'sql-union-or',
      `UNION ALL branches on ${leftTable} are disjoint, so they match one SELECT with OR. Fix: combine the predicates with OR.`
    );
  }
}

function simpleSelect(select: Node): boolean {
  return (
    select.with == null &&
    !hasLimit(select) &&
    select.orderby == null &&
    select.groupby == null &&
    !(isNode(select.distinct) && select.distinct.type === 'DISTINCT') &&
    fromItems(select.from).length === 1
  );
}

function singleTable(select: Node): string | null {
  const item = fromItems(select.from)[0];
  if (item === undefined || item.join != null) return null;
  return tableName(item);
}

function uniqueProjection(select: Node, relations: readonly Rel[]): boolean {
  const relation = relations.length === 1 ? relations[0] : undefined;
  if (relation === undefined || relation.uniqueKeys.length === 0) return false;
  const columns = asArray(select.columns);
  if (columns.length === 1 && isStar(columns[0])) return true;
  const names = new Set(columns.map(selectItemName).filter((name) => name !== null));
  return relation.uniqueKeys.some((key) => key.every((column) => names.has(column)));
}

function sameProjection(left: Node, right: Node): boolean {
  const leftColumns = asArray(left.columns);
  const rightColumns = asArray(right.columns);
  if (leftColumns.length === 1 && rightColumns.length === 1 && isStar(leftColumns[0]) && isStar(rightColumns[0]))
    return true;
  const leftNames = leftColumns.map(selectItemName);
  const rightNames = asArray(right.columns).map(selectItemName);
  if (leftNames.length !== rightNames.length || leftNames.includes(null)) return false;
  return leftNames.every((name, index) => name === rightNames[index]);
}

function disjoint(left: unknown, right: unknown): boolean {
  const a = lonePredicate(left);
  const b = lonePredicate(right);
  if (a === null || b === null || a.column !== b.column) return false;
  if (a.kind === 'null' && b.kind === 'not-null') return true;
  if (a.kind === 'not-null' && b.kind === 'null') return true;
  return a.kind === 'eq' && b.kind === 'eq' && a.value !== b.value;
}

function lonePredicate(
  expr: unknown
): { column: string; kind: 'eq' | 'null' | 'not-null'; value: string } | null {
  if (!isNode(expr) || expr.type !== 'binary_expr') return null;
  const operator = String(expr.operator).toUpperCase();
  const left = isNode(expr.left) ? expr.left : null;
  const right = isNode(expr.right) ? expr.right : null;
  if (left === null || right === null) return null;
  const column = columnRef(left);
  if (column === null) return null;
  if (operator === '=' && (right.type === 'single_quote_string' || right.type === 'number' || right.type === 'bool')) {
    return { column: column.name, kind: 'eq', value: String(right.value) };
  }
  if (operator === 'IS' && right.type === 'null') return { column: column.name, kind: 'null', value: '' };
  if (operator === 'IS NOT' && right.type === 'null')
    return { column: column.name, kind: 'not-null', value: '' };
  return null;
}

function walkExpr(value: unknown, scope: Scope, ctx: Ctx): void {
  walkNodes(value, (node) => {
    if (node.type === 'select') {
      analyzeSelect(node, ctx, [...scope.local, ...scope.outer]);
      return false;
    }
    const ref = columnRef(node);
    if (ref !== null) {
      resolveColumn(ref, scope, ctx);
      if (isNode(node.value)) walkExpr(node.value, scope, ctx);
      return false;
    }
    if (node.type === 'binary_expr') checkBinary(node, scope, ctx);
    if (node.type === 'function' || node.type === 'aggr_func') checkFunction(node, ctx);
    return true;
  });
}

function walkNodes(value: unknown, visit: (node: Node) => boolean): void {
  const pending: unknown[] = [value];
  let steps = 0;
  while (pending.length > 0 && steps < 20_000) {
    steps += 1;
    const current = pending.pop();
    if (Array.isArray(current)) {
      for (let index = current.length - 1; index >= 0; index -= 1) pending.push(current[index]);
      continue;
    }
    if (!isNode(current)) continue;
    if (!visit(current)) continue;
    const values = Object.values(current);
    for (let index = values.length - 1; index >= 0; index -= 1) pending.push(values[index]);
  }
}

function resolveColumn(
  ref: { table: string | null; name: string },
  scope: Scope,
  ctx: Ctx
): void {
  if (ref.name === '*') {
    if (ref.table !== null && !scope.local.concat(scope.outer).some((relation) => relation.alias === ref.table)) {
      ctx.report.add(
        'sql-unknown-column',
        `Alias ${ref.table} is not in FROM. Fix: use an alias that the FROM clause defines.`
      );
    }
    return;
  }
  const status =
    ref.table === null
      ? resolveUnqualified(ref.name, scope)
      : lookupQualified(ref.name, ref.table, [...scope.local, ...scope.outer]);
  if (status === 'ok' || (status === 'unproven' && ctx.engine)) return;
  if (status === 'retired') {
    ctx.report.add(
      'sql-retired-column',
      `Column ${ref.name} is retired. Fix: stop reading it. Tombstones stay in the schema so old rows still sync, but new SQL must not use them.`
    );
    return;
  }
  if (status === 'ambiguous') {
    ctx.report.add(
      'sql-ambiguous-column',
      `Column ${ref.name} exists on more than one table in this FROM. Fix: qualify it with the table alias.`
    );
    return;
  }
  if (
    ctx.fixture &&
    (status === 'unproven' || status === 'missing') &&
    scope.local.concat(scope.outer).some((relation) => relation.columns === null)
  )
    return;
  if (status === 'unproven') {
    ctx.report.add(
      'sql-unproven-column',
      `Column ${ref.name} could not be resolved to one schema column. Fix: qualify it, or list explicit columns instead of SELECT *.`
    );
    return;
  }
  const target = ref.table === null ? ref.name : `${ref.table}.${ref.name}`;
  ctx.report.add(
    'sql-unknown-column',
    `Column ${target} is not in the schema. Fix: use a column from defineTable, including id, created_at, updated_at, and deleted_at.`
  );
}

function resolveUnqualified(name: string, scope: Scope): 'ok' | 'missing' | 'ambiguous' | 'unproven' | 'retired' {
  const local = classify(name, scope.local);
  if (local === 'ok' || local === 'ambiguous' || local === 'retired' || local === 'unproven') return local;
  if (scope.local.length === 0) return classify(name, scope.outer);
  const outer = classify(name, scope.outer);
  return outer === 'ok' ? 'ok' : 'missing';
}

function lookupQualified(
  name: string,
  table: string,
  relations: readonly Rel[]
): 'ok' | 'missing' | 'ambiguous' | 'unproven' | 'retired' {
  const relation = relations.find((item) => item.alias === table);
  if (relation === undefined) return 'missing';
  if (relation.columns === null) return 'unproven';
  if (relation.columns.has(name)) return 'ok';
  if (relation.retired.has(name)) return 'retired';
  return 'missing';
}

function classify(
  name: string,
  relations: readonly Rel[]
): 'ok' | 'missing' | 'ambiguous' | 'unproven' | 'retired' {
  const known = relations.filter((relation) => relation.columns?.has(name) === true);
  const unproven = relations.filter((relation) => relation.columns === null);
  const retired = relations.filter(
    (relation) => relation.retired.has(name) && relation.columns?.has(name) !== true
  );
  if (known.length > 1) return 'ambiguous';
  if (known.length === 1 && unproven.length > 0) return 'unproven';
  if (known.length === 1) return 'ok';
  if (unproven.length > 0) return 'unproven';
  if (retired.length > 0) return 'retired';
  return 'missing';
}

function checkColumnName(relation: Rel, name: string, table: string | null, ctx: Ctx): void {
  resolveColumn({ table: table ?? relation.alias, name }, { local: [relation], outer: [] }, ctx);
}

function checkBinary(node: Node, scope: Scope, ctx: Ctx): void {
  const operator = String(node.operator).toUpperCase();
  const left = isNode(node.left) ? node.left : null;
  const right = isNode(node.right) ? node.right : null;
  if (left === null || right === null) return;
  if ((operator === '=' || operator === '!=' || operator === '<>') && (left.type === 'null' || right.type === 'null')) {
    ctx.report.add(
      'sql-null-eq',
      `${operator} NULL is never true in SQL. Fix: use IS NULL or IS NOT NULL.`
    );
  }
  if (operator === '/' && !ctx.engine && integerSide(left, scope) === true && integerSide(right, scope) === true) {
    ctx.report.add(
      'sql-integer-division',
      'Dividing two integers yields an integer on SQLite and a numeric value on Postgres. Fix: cast at least one side with CAST(x AS REAL).'
    );
  }
  if ('= != <> < > <= >='.split(' ').includes(operator)) checkCompare(left, right, scope, ctx);
}

function checkCompare(left: Node, right: Node, scope: Scope, ctx: Ctx): void {
  const column = columnTypeOf(left, scope) ?? columnTypeOf(right, scope);
  const literal = literalKind(columnTypeOf(left, scope) === null ? left : right);
  if (column === null || column === 'unknown' || literal === null || literal === 'null') return;
  const numericColumn = column === 'integer' || column === 'real' || column === 'numeric';
  const textColumn = column === 'text' || column === 'uuid';
  const timeColumn = column === 'timestamp' || column === 'date';
  if (column === 'boolean') {
    const other = columnTypeOf(left, scope) === null ? left : right;
    const text = literalText(other);
    if (literalKind(other) === 'int' && (text === '0' || text === '1')) return;
    ctx.report.add(
      'sql-type-compare',
      'A boolean column is being compared with a value other than 0 or 1. Fix: compare it with 0 or 1, which both engines store for booleans.'
    );
    return;
  }
  if ((textColumn || timeColumn || column === 'json') && (literal === 'int' || literal === 'number')) {
    ctx.report.add(
      'sql-type-compare',
      `${column} compared with a number does not mean the same thing on SQLite and Postgres. Fix: compare it with a string of the stored representation.`
    );
  }
  if (numericColumn && literal === 'string') {
    ctx.report.add(
      'sql-type-compare',
      `${column} compared with a string coerces differently on SQLite and Postgres. Fix: compare it with a number.`
    );
  }
}

function columnTypeOf(node: Node, scope: Scope): string | null {
  const ref = columnRef(node);
  if (ref === null || ref.name === '*') return null;
  const relations = [...scope.local, ...scope.outer];
  if (ref.table !== null) {
    const relation = relations.find((item) => item.alias === ref.table);
    return relation?.columns?.get(ref.name) ?? null;
  }
  const types = relations
    .map((relation) => relation.columns?.get(ref.name))
    .filter((type): type is string => type !== undefined);
  return types.length === 1 ? (types[0] ?? null) : null;
}

function literalText(node: Node): string | null {
  if (node.type === 'number' || node.type === 'single_quote_string' || node.type === 'bool')
    return String(node.value);
  return null;
}

function literalKind(node: Node): 'int' | 'number' | 'string' | 'null' | null {
  if (node.type === 'number') return /^-?\d+$/.test(String(node.value)) ? 'int' : 'number';
  if (node.type === 'single_quote_string' || node.type === 'double_quote_string') return 'string';
  if (node.type === 'null') return 'null';
  return null;
}

function integerSide(node: Node, scope: Scope): boolean | null {
  if (node.type === 'number') return /^-?\d+$/.test(String(node.value));
  if (node.type === 'cast') {
    const target = castTarget(node);
    if (target === null) return null;
    if (target === 'integer' || target === 'int' || target === 'bigint') return true;
    if (target === 'real' || target === 'float' || target === 'numeric' || target === 'double') return false;
    return null;
  }
  const type = columnTypeOf(node, scope);
  if (type === null || type === 'unknown') return null;
  return type === 'integer';
}

function castTarget(node: Node): string | null {
  const target = node.target;
  if (!Array.isArray(target) || !isNode(target[0])) return null;
  const dataType = target[0].dataType;
  return typeof dataType === 'string' ? dataType.toLowerCase() : null;
}

function checkFunction(node: Node, ctx: Ctx): void {
  if (ctx.engine) return;
  const name = functionName(node);
  if (name === null) {
    ctx.report.add(
      'sql-unknown-function',
      'A function call could not be named. Fix: call a function from the portable list, such as coalesce, json_extract, or count.'
    );
    return;
  }
  if (!FUNCTIONS.has(name)) {
    ctx.report.add(
      'sql-unknown-function',
      `Function ${name} is not in the portable subset. Fix: use coalesce, json_extract, count, sum, min, max, lower, or another listed function. ifnull and group_concat are engine-specific.`
    );
  }
}
