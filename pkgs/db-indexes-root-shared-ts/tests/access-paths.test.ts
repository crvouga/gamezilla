import { expect, test } from 'bun:test';
import { parseWithNodeSqlParser } from '@pkgs/db-indexes-root-shared-ts/parse-node-sql';

function pathsOf(sql: string, table: string) {
  const parsed = parseWithNodeSqlParser(sql, 'PostgreSQL');
  expect(parsed.ok).toBe(true);
  return parsed.paths
    .filter((path) => path.table === table)
    .map(({ equality, range, orderBy, partialPredicate }) => ({
      equality,
      range,
      orderBy,
      partialPredicate,
    }));
}

test('an ordered top-N driver joined to a primary key reads in order', () => {
  expect(
    pathsOf(
      `
        SELECT s.id, p.username FROM spaces AS s
        INNER JOIN profile AS p ON p.id = s.host_id AND p.deleted_at IS NULL
        WHERE s.stopped_at IS NULL AND s.ended_at IS NULL
          AND s.deleted_at IS NULL AND s.host_id <> $1
        ORDER BY s.updated_at DESC LIMIT 40
      `,
      'spaces'
    )
  ).toEqual([
    {
      equality: ['stopped_at', 'ended_at'],
      range: [],
      orderBy: ['updated_at'],
      partialPredicate: 'deleted_at IS NULL',
    },
  ]);
});

test('an ordered driver keeps its probe path when the join is not on a primary key', () => {
  expect(
    pathsOf(
      `
        SELECT n.title FROM notes AS n
        JOIN devices AS d ON n.owner_id = d.user_id
        WHERE n.kind = $1 ORDER BY n.created_at
      `,
      'notes'
    ).map((path) => path.equality)
  ).toEqual([['kind', 'owner_id'], ['kind']]);
});

test('correlated outer columns are constants for the inner access', () => {
  expect(
    pathsOf(
      `
        SELECT s.id FROM spaces AS s WHERE NOT EXISTS (
          SELECT 1 FROM spaces_users AS mine
          WHERE mine.space_id = s.id AND mine.user_id = $1
        )
      `,
      'spaces_users'
    )
  ).toEqual([
    {
      equality: ['space_id', 'user_id'],
      range: [],
      orderBy: [],
      partialPredicate: null,
    },
  ]);
});

test('a join with no constant filter on any table is an unfiltered scan', () => {
  const parsed = parseWithNodeSqlParser(
    `
      SELECT p.id FROM profile AS p
      LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = p.id
      WHERE p.id <> $1 AND p.username_norm <> '' LIMIT 60
    `,
    'PostgreSQL'
  );
  expect(parsed.antiPatterns?.map((a) => a.reason)).toEqual([
    'unfiltered_scan',
  ]);
});

test('a sargable filter or a bounded CTE source is not an unfiltered scan', () => {
  for (const sql of [
    `SELECT p.id FROM profile AS p
     LEFT JOIN profile_privacy_settings AS ps ON ps.owner_id = p.id
     WHERE p.username_norm > '' LIMIT 60`,
    `WITH picked AS (SELECT id FROM spaces WHERE host_id = $1 LIMIT 5)
     SELECT su.user_id FROM picked AS pk
     JOIN spaces_users AS su ON su.space_id = pk.id
     JOIN profile AS p ON p.id = su.user_id`,
  ]) {
    expect(parseWithNodeSqlParser(sql, 'PostgreSQL').antiPatterns).toEqual([]);
  }
});

test('explicit null placement stays an ordered index path on both grammars', () => {
  const sql = `SELECT id FROM chess_puzzles ORDER BY popularity DESC NULLS LAST, nb_plays DESC NULLS LAST, id ASC`;
  for (const dialect of ['Sqlite', 'PostgreSQL'] as const) {
    const parsed = parseWithNodeSqlParser(sql, dialect);
    expect(parsed.ok).toBe(true);
    expect(
      parsed.paths.find((path) => path.table === 'chess_puzzles')?.orderBy
    ).toEqual(['popularity', 'nb_plays', 'id']);
  }
});
