import { expect, test } from 'bun:test';
import { parseWithNodeSqlParser } from '@pkgs/db-indexes-root-shared-ts/parse-node-sql';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const dialect = fc.constantFrom('PostgreSQL' as const, 'Sqlite' as const);
const aliases = fc.tuple(
  fc.constantFrom('a', 'left_side'),
  fc.constantFrom('b', 'right_side')
);

test('joined filters, projections, ordering and partial predicates stay on their tables', () => {
  assertProperty(
    'join column ownership',
    fc.property(
      dialect,
      aliases,
      fc.boolean(),
      (dbDialect, [a, b], reverse) => {
        const from = reverse
          ? `devices ${b} JOIN notes ${a}`
          : `notes ${a} JOIN devices ${b}`;
        const parsed = parseWithNodeSqlParser(
          `
      SELECT ${a}.title, ${b}.label FROM ${from}
      ON ${a}.owner_id = ${b}.user_id
      WHERE ${b}.device_id = ? AND ${a}.created_at > ? AND ${a}.deleted_at IS NULL
      ORDER BY ${b}.label, ${a}.title
    `,
          dbDialect
        );
        expect(parsed.ok).toBe(true);
        expect(parsed.paths.find((path) => path.table === 'notes')).toEqual({
          table: 'notes',
          equality: ['owner_id'],
          range: ['created_at'],
          orderBy: ['title'],
          selectList: ['title'],
          partialPredicate: 'deleted_at IS NULL',
        });
        expect(parsed.paths.find((path) => path.table === 'devices')).toEqual({
          table: 'devices',
          equality: ['device_id', 'user_id'],
          range: [],
          orderBy: ['label'],
          selectList: ['label'],
          partialPredicate: null,
        });
      }
    )
  );
});

test('correlated subqueries keep outer columns out of the inner access path', () => {
  assertProperty(
    'subquery column ownership',
    fc.property(dialect, aliases, (dbDialect, [a, b]) => {
      const parsed = parseWithNodeSqlParser(
        `
      SELECT ${a}.title FROM notes ${a} WHERE ${a}.owner_id IN (
        SELECT ${b}.user_id FROM devices ${b}
        WHERE ${b}.device_id = ? AND ${b}.user_id = ${a}.owner_id
      )
    `,
        dbDialect
      );
      expect(parsed.ok).toBe(true);
      expect(parsed.paths.map((path) => [path.table, path.equality])).toEqual([
        ['notes', ['owner_id']],
        ['devices', ['device_id', 'user_id']],
      ]);
    })
  );
});

test('self joins keep separate access paths for each alias', () => {
  assertProperty(
    'self join column ownership',
    fc.property(dialect, aliases, (dbDialect, [a, b]) => {
      const parsed = parseWithNodeSqlParser(
        `
      SELECT ${a}.*, ${b}.title FROM notes ${a} JOIN notes ${b}
      ON ${a}.parent_id = ${b}.id WHERE ${a}.owner_id = ?
    `,
        dbDialect
      );
      expect(parsed.ok).toBe(true);
      expect(
        parsed.paths.map((path) => [path.equality, path.selectList])
      ).toEqual([
        [['owner_id', 'parent_id'], ['*']],
        [['id'], ['title']],
      ]);
    })
  );
});

test('CTE names are excluded from parsed tables and access paths while keeping base table paths', () => {
  const parsed = parseWithNodeSqlParser(
    `
      WITH recent_notes AS (
        SELECT id, owner_id FROM notes WHERE owner_id = $1 AND deleted_at IS NULL
      )
      SELECT rn.id, d.label
      FROM recent_notes rn
      JOIN devices d ON d.user_id = rn.owner_id
      WHERE d.deleted_at IS NULL
    `,
    'PostgreSQL'
  );
  expect(parsed.ok).toBe(true);
  expect([...parsed.tables].sort()).toEqual(['devices', 'notes']);
  expect(parsed.paths.map((path) => path.table).sort()).toEqual([
    'devices',
    'notes',
  ]);
  expect(parsed.paths.find((path) => path.table === 'notes')).toEqual({
    table: 'notes',
    equality: ['owner_id'],
    range: [],
    orderBy: [],
    selectList: ['id', 'owner_id'],
    partialPredicate: 'deleted_at IS NULL',
  });
  expect(parsed.paths.find((path) => path.table === 'devices')).toEqual({
    table: 'devices',
    equality: ['user_id'],
    range: [],
    orderBy: [],
    selectList: ['label'],
    partialPredicate: 'deleted_at IS NULL',
  });
});

test('derived-table joins preserve ON equality predicates on base tables', () => {
  const parsed = parseWithNodeSqlParser(
    `
      SELECT s.id
      FROM spaces AS s
      INNER JOIN (SELECT user_id AS uid FROM members WHERE group_id = ?) AS m
        ON s.host_id = m.uid
    `,
    'Sqlite'
  );
  expect(parsed.ok).toBe(true);
  expect(parsed.paths.find((path) => path.table === 'spaces')).toEqual({
    table: 'spaces',
    equality: ['host_id'],
    range: [],
    orderBy: [],
    selectList: ['id'],
    partialPredicate: null,
  });
});

test('unrelated OR clauses do not erase join equality or partial predicates on other tables', () => {
  const parsed = parseWithNodeSqlParser(
    `
      SELECT p.id
      FROM links AS l
      JOIN profiles AS p ON p.id = l.target_id AND p.deleted_at IS NULL
      WHERE (l.left_id = $1 OR l.right_id = $1) AND l.deleted_at IS NULL
    `,
    'PostgreSQL'
  );
  expect(parsed.ok).toBe(true);
  expect(parsed.paths.filter((path) => path.table === 'profiles')).toEqual([
    {
      table: 'profiles',
      equality: ['id'],
      range: [],
      orderBy: [],
      selectList: ['id'],
      partialPredicate: 'deleted_at IS NULL',
    },
  ]);
  expect(parsed.paths.filter((path) => path.table === 'links')).toEqual([
    {
      table: 'links',
      equality: ['target_id', 'left_id'],
      range: [],
      orderBy: [],
      selectList: [],
      partialPredicate: 'deleted_at IS NULL',
    },
    {
      table: 'links',
      equality: ['target_id', 'right_id'],
      range: [],
      orderBy: [],
      selectList: [],
      partialPredicate: 'deleted_at IS NULL',
    },
  ]);
});
