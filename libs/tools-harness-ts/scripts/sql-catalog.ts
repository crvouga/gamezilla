import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { REPO_ROOT } from './lint-package-inputs';
import { isProductionSource } from './production-source';

export type SqlColumnType =
  | 'uuid'
  | 'text'
  | 'integer'
  | 'boolean'
  | 'timestamp'
  | 'json'
  | 'real'
  | 'blob'
  | 'numeric'
  | 'date';

export type SqlTable = {
  readonly columns: ReadonlyMap<string, SqlColumnType>;
  readonly retired: ReadonlyMap<string, SqlColumnType>;
  readonly uniqueKeys: readonly (readonly string[])[];
  readonly indexes: readonly (readonly string[])[];
};

export type SqlCatalog = {
  readonly tables: ReadonlyMap<string, SqlTable>;
  readonly fingerprint: string;
};

const IMPLICIT: readonly [string, SqlColumnType][] = [
  ['id', 'text'],
  ['created_at', 'timestamp'],
  ['updated_at', 'timestamp'],
  ['deleted_at', 'timestamp'],
];

const COLUMN_TYPES = new Set<string>([
  'uuid',
  'text',
  'integer',
  'boolean',
  'timestamp',
  'json',
  'real',
  'blob',
  'numeric',
  'date',
]);

export const SQL_CATALOG_GLOBS = [
  'libs/*/src/**/*table*.ts',
  'libs/game-session-sub-shared-ts/src/game-session-seats.ts',
  'libs/game-session-sub-shared-ts/src/lesson-completions.ts',
  'pkgs/auth-inhouse-shared-ts/src/tables.ts',
  'pkgs/entity-store-shared-ts/src/tables.ts',
  'pkgs/kv-root-shared-ts/src/tables.ts',
  'pkgs/matchmaking-sql-shared-ts/src/tables.ts',
  'pkgs/outbox-shared-ts/src/tables.ts',
  'pkgs/sync-engine-shared-ts/src/tables.ts',
] as const;

export function isSqlCatalogSource(path: string): boolean {
  if (!isProductionSource(path)) return false;
  if (path.includes('/tests/')) return false;
  if (path.includes('-harness-')) return false;
  if (path.startsWith('pkgs/db-schema-')) return false;
  if (path.startsWith('pkgs/db-indexes-')) return false;
  if (path.startsWith('pkgs/sql-client-')) return false;
  if (path.endsWith('/define-table.ts')) return false;
  return path.startsWith('libs/') || path.startsWith('pkgs/');
}

function propName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return null;
}

function stringLiteral(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  return null;
}

function property(
  object: ts.ObjectLiteralExpression,
  name: string
): ts.Expression | null {
  for (const element of object.properties) {
    if (!ts.isPropertyAssignment(element)) continue;
    if (propName(element.name) === name) return element.initializer;
  }
  return null;
}

function columnType(expr: ts.Expression, path: string): SqlColumnType {
  const literal = stringLiteral(expr);
  if (literal !== null && COLUMN_TYPES.has(literal)) return literal as SqlColumnType;
  if (ts.isObjectLiteralExpression(expr)) {
    const typeExpr = property(expr, 'type');
    const nested = typeExpr === null ? null : stringLiteral(typeExpr);
    if (nested !== null && COLUMN_TYPES.has(nested)) return nested as SqlColumnType;
  }
  throw new Error(`${path}: column type is not a schema token`);
}

function stringArray(expr: ts.Expression, path: string): string[] {
  if (!ts.isArrayLiteralExpression(expr))
    throw new Error(`${path}: expected an array of column names`);
  return expr.elements.map((element, index) => {
    if (!ts.isStringLiteral(element))
      throw new Error(`${path}[${String(index)}]: expected a string`);
    return element.text;
  });
}

function indexList(expr: ts.Expression, path: string): string[][] {
  if (!ts.isArrayLiteralExpression(expr))
    throw new Error(`${path}: expected an index list`);
  return expr.elements.map((element, index) => {
    if (ts.isStringLiteral(element)) return [element.text];
    return stringArray(element, `${path}[${String(index)}]`);
  });
}

function retiredColumns(
  expr: ts.Expression | null,
  path: string
): Map<string, SqlColumnType> {
  const retired = new Map<string, SqlColumnType>();
  if (expr === null) return retired;
  if (!ts.isArrayLiteralExpression(expr))
    throw new Error(`${path}: retiredColumns must be an array`);
  for (const element of expr.elements) {
    if (!ts.isObjectLiteralExpression(element))
      throw new Error(`${path}: retired column must be an object`);
    const nameExpr = property(element, 'name');
    const typeExpr = property(element, 'type');
    if (nameExpr === null || typeExpr === null)
      throw new Error(`${path}: retired column needs name and type`);
    const name = stringLiteral(nameExpr);
    if (name === null) throw new Error(`${path}: retired name must be literal`);
    retired.set(name, columnType(typeExpr, path));
  }
  return retired;
}

function tableFromObject(
  object: ts.ObjectLiteralExpression,
  path: string
): { name: string; table: SqlTable } {
  const nameExpr = property(object, 'name');
  const columnsExpr = property(object, 'columns');
  if (nameExpr === null || columnsExpr === null)
    throw new Error(`${path}: defineTable needs name and columns`);
  const name = stringLiteral(nameExpr);
  if (name === null) throw new Error(`${path}: table name must be a literal`);
  if (!ts.isObjectLiteralExpression(columnsExpr))
    throw new Error(`${path}: columns must be an object literal`);
  const columns = new Map<string, SqlColumnType>();
  for (const [implicit, type] of IMPLICIT) columns.set(implicit, type);
  for (const element of columnsExpr.properties) {
    if (!ts.isPropertyAssignment(element))
      throw new Error(`${path}: column entries must be literals`);
    const column = propName(element.name);
    if (column === null) throw new Error(`${path}: column name must be literal`);
    columns.set(column, columnType(element.initializer, `${path}.${column}`));
  }
  const indexExpr = property(object, 'indexes');
  const uniqueExpr = property(object, 'uniqueIndexes');
  const indexes = indexExpr === null ? [] : indexList(indexExpr, `${path}.indexes`);
  const unique =
    uniqueExpr === null ? [] : indexList(uniqueExpr, `${path}.uniqueIndexes`);
  return {
    name,
    table: {
      columns,
      retired: retiredColumns(property(object, 'retiredColumns'), path),
      uniqueKeys: [['id'], ...unique],
      indexes,
    },
  };
}

export function tablesInSource(path: string, text: string): SqlCatalog['tables'] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const tables = new Map<string, SqlTable>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'defineTable' &&
      node.arguments[0] !== undefined &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      const defined = tableFromObject(node.arguments[0], path);
      if (tables.has(defined.name))
        throw new Error(`${path}: duplicate table ${defined.name}`);
      tables.set(defined.name, defined.table);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return tables;
}

function catalogFiles(): string[] {
  const result = spawnSync(
    'git',
    ['grep', '-l', 'defineTable(', '--', '*.ts'],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  if (result.status !== 0 && result.status !== 1)
    throw new Error('git grep defineTable failed');
  return result.stdout
    .split('\n')
    .filter((path) => path.length > 0 && isSqlCatalogSource(path))
    .sort();
}

function fingerprintOf(tables: ReadonlyMap<string, SqlTable>): string {
  const parts: string[] = [];
  for (const name of [...tables.keys()].sort()) {
    const table = tables.get(name);
    if (table === undefined) continue;
    const columns = [...table.columns.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([column, type]) => `${column}:${type}`)
      .join(',');
    const retired = [...table.retired.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([column, type]) => `${column}:${type}`)
      .join(',');
    parts.push(`${name}|${columns}|${retired}`);
  }
  return parts.join('\n');
}

let cached: SqlCatalog | null = null;

export function loadSqlCatalog(): SqlCatalog {
  if (cached !== null) return cached;
  const tables = new Map<string, SqlTable>();
  for (const path of catalogFiles()) {
    const text = readFileSync(join(REPO_ROOT, path), 'utf8');
    for (const [name, table] of tablesInSource(path, text)) {
      if (tables.has(name))
        throw new Error(`duplicate table ${name} in ${path}`);
      tables.set(name, table);
    }
  }
  cached = { tables, fingerprint: fingerprintOf(tables) };
  return cached;
}

export function catalogCovers(path: string): boolean {
  const normalized = path.replaceAll('\\', '/');
  return SQL_CATALOG_GLOBS.some((glob) => globToRegExp(glob).test(normalized));
}

function globToRegExp(glob: string): RegExp {
  const pattern = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '{{GLOBSTAR}}')
    .replace(/\*\*/g, '{{GLOBSTAR}}')
    .replace(/\*/g, '[^/]*')
    .replace(/\{\{GLOBSTAR\}\}/g, '(?:.*/)?');
  return new RegExp(`^${pattern}$`);
}
