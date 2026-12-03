import { assert } from '@pkgs/assert-root-shared-ts/singleton';

export function assertSqliteQuery(query: string): asserts query is string {
  const trimmed = query.trimStart().toUpperCase();

  const allowedPrefixes = [
    'SELECT ',
    'INSERT ',
    'UPDATE ',
    'DELETE ',
    'WITH ',
    'CREATE ',
    'ALTER ',
    'DROP ',
    'BEGIN ',
    'COMMIT',
    'ROLLBACK',
    'REPLACE ',
    'VACUUM',
    'PRAGMA ',
    'EXPLAIN ',
    'ATTACH ',
    'DETACH ',
    'ANALYZE ',
    'SAVEPOINT ',
    'RELEASE ',
  ];

  const matches = allowedPrefixes.some((prefix) => trimmed.startsWith(prefix));

  assert.ok(matches, 'Invalid SQLite query', { query: trimmed.slice(0, 50) });
}
