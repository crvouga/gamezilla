import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './lint-package-inputs';
import { analyzeSqlStatements, type SqlDiagnostic } from './sql-analyze';
import { isEngineSqlPath } from './sql-boundary';
import { loadSqlCatalog, type SqlCatalog } from './sql-catalog';
import { discoverSql, type SqlIssue, type SqlStatement } from './sql-resolve';

export type SqlVerifySource = {
  readonly path: string;
  readonly text: string;
};

export type SqlVerifyOptions = {
  readonly catalog?: SqlCatalog;
  readonly read?: (path: string) => string | null;
  readonly engine?: (path: string) => boolean;
};

function readRepo(path: string): string | null {
  if (path.includes('..')) return null;
  try {
    return readFileSync(join(REPO_ROOT, path), 'utf8');
  } catch {
    return null;
  }
}

export function explainSql(
  sources: readonly SqlVerifySource[],
  options: SqlVerifyOptions = {}
): { readonly statements: readonly SqlStatement[]; readonly issues: readonly SqlIssue[] } {
  return discoverSql({
    sources,
    read: (path) => options.read?.(path) ?? readRepo(path),
    engine: options.engine ?? isEngineSqlPath,
  });
}

const SQL_WORDS = [
  'select',
  'insert',
  'update',
  'delete',
  'with',
  'pragma',
  'create',
  'drop',
  'alter',
  'begin',
  'commit',
  'rollback',
  'vacuum',
  'explain',
] as const;

function isIdentChar(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 36
  );
}

function isGap(code: number): boolean {
  return code === 32 || code === 9 || code === 10;
}

function tagBefore(text: string, tick: number): boolean {
  let cursor = tick - 1;
  while (cursor > 0 && isGap(text.charCodeAt(cursor))) cursor -= 1;
  const before = text.charCodeAt(cursor);
  return isIdentChar(before) || before === 62;
}

function hasTaggedTemplate(text: string): boolean {
  let from = 0;
  for (;;) {
    const tick = text.indexOf('`', from);
    if (tick <= 0) return false;
    if (tagBefore(text, tick)) return true;
    from = tick + 1;
  }
}

function sqlWordAt(text: string, start: number): boolean {
  let cursor = start;
  while (cursor < text.length && isGap(text.charCodeAt(cursor))) cursor += 1;
  const slice = text.slice(cursor, cursor + 12).toLowerCase();
  return SQL_WORDS.some(
    (word) => slice.startsWith(word) && !isIdentChar(slice.charCodeAt(word.length))
  );
}

function hasSqlLiteral(text: string): boolean {
  for (const quote of ["'", '"', '`']) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(quote, from);
      if (at < 0) break;
      if (sqlWordAt(text, at + 1)) return true;
      from = at + 1;
    }
  }
  return false;
}

const SQL_SNIPPETS = [
  'raw(',
  'unsafe(',
  'ident(',
  'idents(',
  'new Sql',
  'bun:sqlite',
  'better-sqlite3',
  "from 'pg'",
  'from "pg"',
  "from 'postgres'",
  'from "postgres"',
  '.query(',
  '.exec(',
  '.prepare(',
] as const;

// indexOf scan. A starred identifier regex is quadratic on long lines in this runtime.
function mayContainSql(text: string): boolean {
  if (hasTaggedTemplate(text)) return true;
  if (SQL_SNIPPETS.some((snippet) => text.includes(snippet))) return true;
  return hasSqlLiteral(text);
}

export function sqlVerifyViolations(
  sources: readonly SqlVerifySource[],
  options: SqlVerifyOptions = {}
): string[] {
  const relevant = sources.filter((source) => mayContainSql(source.text));
  if (relevant.length === 0) return [];
  const discovered = explainSql(relevant, options);
  const catalog =
    discovered.statements.length === 0
      ? null
      : (options.catalog ?? loadSqlCatalog());
  const analyzed =
    catalog === null ? [] : analyzeSqlStatements(discovered.statements, catalog);
  return [
    ...discovered.issues.map((issue) => formatSqlDiagnostic(issue)),
    ...analyzed.map((issue) => formatSqlDiagnostic(issue)),
  ];
}

export function formatSqlDiagnostic(issue: SqlIssue | SqlDiagnostic): string {
  return `${issue.path}:${String(issue.line)}: ${issue.rule}: ${issue.detail}`;
}

if (import.meta.main) {
  const listed = spawnSync('git', ['ls-files', '*.ts', '*.tsx'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (listed.status !== 0) throw new Error('git ls-files failed');
  const started = Date.now();
  const sources: SqlVerifySource[] = [];
  for (const path of listed.stdout.split('\n')) {
    if (path === '') continue;
    let text: string;
    try {
      text = readFileSync(join(REPO_ROOT, path), 'utf8');
    } catch {
      continue;
    }
    if (!mayContainSql(text)) continue;
    sources.push({ path, text });
  }
  console.error(JSON.stringify({ candidates: sources.length, readMs: Date.now() - started }));
  const violations = sqlVerifyViolations(sources);
  const ms = Date.now() - started;
  console.log(JSON.stringify({ ms, files: sources.length, violations: violations.length }));
  for (const violation of violations) console.log(violation);
  process.exit(violations.length === 0 ? 0 : 1);
}
