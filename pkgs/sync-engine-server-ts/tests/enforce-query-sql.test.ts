import { describe, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  enforceEntitySql,
  enforceResultSql,
} from '@pkgs/sync-engine-server-ts/enforce-query-sql';

describe('entity query enforcement keeps tombstone rules', () => {
  test('a deleted_at predicate is refused because tombstones must sync', () => {
    expect(() =>
      enforceEntitySql(sql`SELECT * FROM notes WHERE deleted_at IS NULL`, 10)
    ).toThrow();
  });

  test('an inline LIMIT is refused', () => {
    expect(() =>
      enforceEntitySql(sql`SELECT * FROM notes LIMIT 3`, 10)
    ).toThrow();
  });

  test('the hard limit is appended with one spare row to detect truncation', () => {
    const enforced = enforceEntitySql(sql`SELECT id FROM notes`, 10);
    expect(enforced.text).toContain('LIMIT');
    expect(enforced.values.at(-1)).toBe(11);
  });
});

describe('result query enforcement serves computed values', () => {
  test('a live-row filter, no deleted_at column and an inline LIMIT are all allowed', () => {
    const enforced = enforceResultSql(
      sql`SELECT owner_id, COUNT(*) AS n FROM games WHERE deleted_at IS NULL GROUP BY owner_id ORDER BY n DESC LIMIT 5`,
      'board',
      []
    );
    expect(enforced.sources).toEqual(['games']);
    expect(enforced.query.text).not.toContain('_sync_q');
    expect(enforced.query.values).toEqual([]);
  });

  test('source rows are never limited before aggregation', () => {
    const query = sql`SELECT COUNT(*) AS n FROM games`;
    expect(enforceResultSql(query, 'total', []).query.text).toBe(query.text);
  });

  test('a write is refused: authoritative results are only read', () => {
    for (const write of [
      sql`INSERT INTO games (id) VALUES (${'g'})`,
      sql`UPDATE games SET score = ${1}`,
      sql`DELETE FROM games`,
    ])
      expect(() => enforceResultSql(write, 'total', ['games'])).toThrow();
  });

  test('an uninferable statement needs declared sources', () => {
    const odd = sql`WITH RECURSIVE broken AS (`;
    expect(() => enforceResultSql(odd, 'odd', [])).toThrow();
  });

  test('joins, CTEs and subqueries are all reported as sources', () => {
    const enforced = enforceResultSql(
      sql`WITH mine AS (SELECT id FROM games) SELECT COUNT(*) FROM mine JOIN users u ON u.id = mine.id WHERE mine.id NOT IN (SELECT id FROM bans)`,
      'multi',
      []
    );
    expect(enforced.sources).toEqual(['bans', 'games', 'users']);
  });
});
