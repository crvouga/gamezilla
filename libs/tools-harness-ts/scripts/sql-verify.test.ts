import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';
import { resetSqlAnalysisCache, sqlParseCount } from './sql-analyze';
import {
  catalogCovers,
  isSqlCatalogSource,
  type SqlCatalog,
  type SqlColumnType,
  type SqlTable,
} from './sql-catalog';
import { REPO_ROOT } from './lint-package-inputs';
import { explainSql, sqlVerifyViolations } from './sql-verify';

function table(columns: ReadonlyArray<readonly [string, SqlColumnType]>, retired: ReadonlyArray<readonly [string, SqlColumnType]> = []): SqlTable {
  return {
    columns: new Map(columns),
    retired: new Map(retired),
    uniqueKeys: [['id']],
    indexes: [],
  };
}

function catalog(extra: ReadonlyArray<readonly [string, SqlTable]> = []): SqlCatalog {
  return {
    fingerprint: 'fixture',
    tables: new Map([
      ['books', table([['id', 'text'], ['title', 'text'], ['pages', 'integer'], ['active', 'boolean'], ['published_at', 'timestamp']])],
      ['loans', table([['id', 'text'], ['book_id', 'text'], ['user_id', 'text']])],
      ...extra,
    ]),
  };
}

function violations(text: string, tables: SqlCatalog = catalog(), path = 'libs/example-shared-ts/src/query.ts'): string[] {
  return sqlVerifyViolations([{ path, text }], { catalog: tables, read: () => null });
}

function rules(text: string, tables?: SqlCatalog, path?: string): string[] {
  return violations(text, tables, path).map((violation) => violation.split(': ')[1] ?? '');
}

const SQL_IMPORT = "import sql, { ident, idents, raw, unsafe } from '@pkgs/sql-root-shared-ts/sql';\n";

test('join and bulk of static lists keep a parseable shape', () => {
  const text = `import sql, { join, bulk } from '@pkgs/sql-root-shared-ts/sql';
    const updated = sql\`UPDATE books SET \${join([sql\`title = \${'a'}\`, sql\`pages = \${1}\`])} WHERE id = \${'b'}\`;
    const inserted = sql\`INSERT INTO books (id, title) VALUES \${bulk([['a', 'b']])}\`;
    const conflict = sql\`INSERT INTO books (id, title) VALUES (\${'a'}, \${'b'}) ON CONFLICT (id) DO NOTHING\`;
  `;
  const explained = explainSql(
    [{ path: 'libs/example-shared-ts/src/query.ts', text }],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'UPDATE books SET title = ?,pages = ? WHERE id = ?',
    'INSERT INTO books (id, title) VALUES (?,?)',
    "INSERT INTO books (id, title) VALUES (?, ?) ON CONFLICT (id) DO NOTHING",
  ]);
  expect(rules(text)).not.toContain('sql-parse');
  expect(rules(text)).not.toContain('sql-sqlite-parse');
});

test('a nested sql fragment is part of the outer statement', () => {
  const explained = explainSql(
    [
      {
        path: 'libs/example-shared-ts/src/query.ts',
        text: `${SQL_IMPORT}export const q = sql\`SELECT id FROM books WHERE \${sql\`title = \${'x'}\`}\`;\n`,
      },
    ],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'SELECT id FROM books WHERE title = ?',
  ]);
});

test('idents accepts a static qualified map and a defineTable name', () => {
  const text = `${SQL_IMPORT}
    const game = defineTable({ name: 'books', columns: { title: 'text' } });
    const cols = ['id', 'title'] as const;
    export const named = sql\`SELECT id FROM \${ident(game.name)}\`;
    export const qualified = sql\`SELECT \${idents(cols.map((column) => \`g.\${column}\`))} FROM books AS g\`;
  `;
  const explained = explainSql(
    [{ path: 'libs/example-shared-ts/src/query.ts', text }],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'SELECT id FROM books',
    'SELECT g.id, g.title FROM books AS g',
  ]);
});

test('a value map and a fragment map stay analyzable', () => {
  const text = `import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
    declare const ids: readonly string[];
    declare const rows: readonly { title: string }[];
    const assignments = rows.map((row) => sql\`title = \${row.title}\`);
    export const listed = sql\`SELECT id FROM books WHERE id IN (\${join(ids.map((id) => id))})\`;
    export const updated = sql\`UPDATE books SET \${join(assignments, ', ')} WHERE id = \${'b'}\`;
  `;
  const explained = explainSql(
    [{ path: 'libs/example-shared-ts/src/query.ts', text }],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'SELECT id FROM books WHERE id IN (?)',
    'UPDATE books SET title = ? WHERE id = ?',
  ]);
  expect(rules(text)).not.toContain('sql-opaque-fragment');
});

test('annotated value lists and chunked value lists are parameters', () => {
  const text = `import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
    declare function runSqlChunks(items: readonly string[], size: number, run: (chunk: readonly string[]) => Promise<void>): Promise<void>;
    export async function load(ids: readonly string[]) {
      return sql\`SELECT id FROM books WHERE id IN (\${join(ids)})\`;
    }
    const setIds: string[] = [];
    await runSqlChunks(setIds, 200, async (chunk) => {
      await runSqlChunks(setIds, 200, async (nested) => {
        return sql\`UPDATE books SET title = \${'a'} WHERE id IN (\${join(nested)})\`;
      });
      return sql\`UPDATE books SET title = \${'a'} WHERE id IN (\${join(chunk)})\`;
    });
  `;
  const explained = explainSql(
    [{ path: 'libs/example-shared-ts/src/query.ts', text }],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'SELECT id FROM books WHERE id IN (?)',
    'UPDATE books SET title = ? WHERE id IN (?)',
    'UPDATE books SET title = ? WHERE id IN (?)',
  ]);
  expect(rules(text)).not.toContain('sql-opaque-fragment');
});

test('WITH is visible to every arm of a UNION', () => {
  const found = rules(
    `${SQL_IMPORT}export const q = sql\`WITH recent AS (SELECT id, title FROM books WHERE pages > \${1}) SELECT id FROM recent UNION ALL SELECT id FROM recent\`;\n`
  );
  expect(found).not.toContain('sql-unknown-table');
  expect(found).not.toContain('sql-unproven-column');
});

test('fixture files may create local tables and still reject raw selects', () => {
  const path = 'libs/example-shared-ts/tests/probe.test.ts';
  const setup = rules(
    `${SQL_IMPORT}export const setup = raw('CREATE TABLE probe (id TEXT)');\nexport const q = sql\`SELECT id FROM probe\`;\n`,
    catalog(),
    path
  );
  expect(setup).not.toContain('sql-raw');
  expect(setup).not.toContain('sql-unsafe');
  expect(setup).not.toContain('sql-unknown-table');
  expect(
    rules(
      `${SQL_IMPORT}export const q = raw('SELECT id FROM books');\n`,
      catalog(),
      path
    )
  ).toContain('sql-raw');
  expect(rules(`${SQL_IMPORT}export const q = sql\`SELECT id FROM probe\`;\n`)).toContain(
    'sql-unknown-table'
  );
});

test('a long identifier line does not stall discovery', () => {
  const text = `const lexicon = '${'a'.repeat(80_000)}';\n`;
  expect(sqlVerifyViolations([{ path: 'libs/example-shared-ts/src/lex.ts', text }])).toEqual([]);
});

test('an alias of the sql tag is still checked against the schema', () => {
  const found = rules(
    "import { default as query } from '@pkgs/sql-root-shared-ts/sql';\nexport const q = query`SELECT missing FROM books`;\n"
  );
  expect(found).toContain('sql-unknown-column');
});

test('a re-export of the sql tag is still checked', () => {
  const files = new Map<string, string>([
    [
      'libs/example-shared-ts/src/alias.ts',
      "export { default } from '@pkgs/sql-root-shared-ts/sql';\n",
    ],
  ]);
  const found = sqlVerifyViolations(
    [
      {
        path: 'libs/example-shared-ts/src/query.ts',
        text: "import sql from './alias';\nexport const q = sql`SELECT missing FROM books`;\n",
      },
    ],
    {
      catalog: catalog(),
      read: (path) => files.get(path) ?? null,
    }
  );
  expect(found.join('\n')).toContain('sql-unknown-column');
});

test('string execution and raw execution are rejected outside the engine boundary', () => {
  const found = rules(
    `${SQL_IMPORT}declare const db: { query: (value: unknown) => void; run: (value: unknown) => void };\ndb.query('SELECT id FROM books');\ndb.run(raw('SELECT id FROM books'));\n`
  );
  expect(found).toContain('sql-untracked-exec');
  expect(found).toContain('sql-raw');
});

test('a string literal inside sql is a parameter, not spliced SQL', () => {
  const explained = explainSql(
    [
      {
        path: 'libs/example-shared-ts/src/query.ts',
        text: `${SQL_IMPORT}export const q = sql\`SELECT id FROM books WHERE title = \${'missing_column'}\`;\n`,
      },
    ],
    { read: () => null }
  );
  expect(explained.statements.map((statement) => statement.sql)).toEqual([
    'SELECT id FROM books WHERE title = ?',
  ]);
  expect(rules(`${SQL_IMPORT}export const q = sql\`SELECT id FROM books WHERE title = \${'missing_column'}\`;\n`)).not.toContain(
    'sql-unknown-column'
  );
});

test('raw drop, dynamic ident, null comparison, unordered limit, and union are rejected', () => {
  const found = rules(
    `${SQL_IMPORT}
      export const dropped = raw('DROP TABLE books');
      export const dynamic = sql\`SELECT \${ident(Math.random().toString())} FROM books\`;
      export const missing = sql\`SELECT \${ident('missing')} FROM books\`;
      export const nulled = sql\`SELECT id FROM books WHERE title = NULL\`;
      export const limited = sql\`SELECT id FROM books LIMIT 10\`;
      export const exists = sql\`SELECT 1 FROM books LIMIT 1\`;
      export const ordered = sql\`SELECT id FROM books ORDER BY id LIMIT 10\`;
      export const pinned = sql\`SELECT id FROM books WHERE id = \${'b'} LIMIT 1\`;
      export const united = sql\`SELECT id FROM books WHERE title = \${'a'} UNION SELECT id FROM books WHERE title = \${'b'}\`;
      export const titled = sql\`SELECT title FROM books WHERE id = \${'a'} UNION SELECT title FROM books WHERE id = \${'b'}\`;
      export const chained = sql\`SELECT id FROM books WHERE title = \${'a'} UNION SELECT id FROM books WHERE title = \${'b'} UNION SELECT id FROM books WHERE title = \${'c'} UNION SELECT id FROM books WHERE title = \${'d'}\`;
      export const columns = sql\`SELECT \${idents(['id', 'title'])} FROM books\`;
    `
  );
  expect(found).toContain('sql-raw');
  expect(found).toContain('sql-dynamic-ident');
  expect(found).toContain('sql-unknown-column');
  expect(found).toContain('sql-null-eq');
  expect(found).toContain('sql-unordered-limit');
  expect(found).toContain('sql-union-or');
  expect(found.filter((rule) => rule === 'sql-union-or')).toHaveLength(1);
  expect(found.filter((rule) => rule === 'sql-unordered-limit')).toHaveLength(1);
});

test('engine-boundary raw SQL is accounted and fixture tables are allowed there', () => {
  const found = violations(
    `${SQL_IMPORT}export const setup = raw('PRAGMA foreign_keys = ON');\nexport const q = sql\`SELECT missing FROM not_a_table\`;\n`,
    catalog(),
    'pkgs/db-schema-root-shared-ts/src/fixture.ts'
  );
  expect(found).toEqual([]);
});

test('schema changes change the diagnostic for the same statement', () => {
  const text = `${SQL_IMPORT}export const q = sql\`SELECT title FROM books\`;\n`;
  expect(rules(text)).not.toContain('sql-unknown-column');
  const withoutTitle = catalog([
    ['books', table([['id', 'text'], ['pages', 'integer']])],
  ]);
  expect(rules(text, withoutTitle)).toContain('sql-unknown-column');
});

test('unknown functions, ambiguous columns, missing joins, and retired columns are rejected', () => {
  const retired = catalog([
    ['books', table([['id', 'text'], ['title', 'text']], [['isbn', 'text']])],
  ]);
  const found = rules(
    `${SQL_IMPORT}
      export const fn = sql\`SELECT ifnull(title, 'x') FROM books\`;
      export const ambiguous = sql\`SELECT id FROM books b JOIN loans l ON b.id = l.book_id\`;
      export const joined = sql\`SELECT b.id FROM books b JOIN loans l\`;
      export const old = sql\`SELECT isbn FROM books\`;
    `,
    retired
  );
  expect(found).toContain('sql-unknown-function');
  expect(found).toContain('sql-ambiguous-column');
  expect(found).toContain('sql-missing-join');
  expect(found).toContain('sql-retired-column');
});

test('direct Sql construction and a direct driver import are rejected', () => {
  const found = rules(
    "import { Sql } from '@pkgs/sql-root-shared-ts/sql';\nimport { Database } from 'bun:sqlite';\nexport const built = new Sql(['SELECT 1'], []);\nexport const db = Database;\n"
  );
  expect(found).toContain('sql-constructor');
  expect(found).toContain('sql-direct-driver');
});

test('identical statement text is parsed once', () => {
  resetSqlAnalysisCache();
  const text = `${SQL_IMPORT}export const q = sql\`SELECT id FROM books WHERE id = \${'b'}\`;\n`;
  rules(text);
  rules(text);
  expect(sqlParseCount()).toBe(1);
});

test('catalog globs cover every production defineTable file', () => {
  const listed = spawnSync('git', ['grep', '-l', 'defineTable(', '--', '*.ts'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  expect(listed.status === 0 || listed.status === 1).toBe(true);
  const turbo = readFileSync(`${REPO_ROOT}/turbo.json`, 'utf8');
  const missed: string[] = [];
  const unhashed: string[] = [];
  for (const path of listed.stdout.split('\n')) {
    if (!isSqlCatalogSource(path)) continue;
    if (!catalogCovers(path)) missed.push(path);
    if (!turbo.includes(`"$TURBO_ROOT$/${path}"`)) unhashed.push(path);
  }
  expect(missed).toEqual([]);
  expect(unhashed).toEqual([]);
});
