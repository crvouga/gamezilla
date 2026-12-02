import { describe, expect, it } from 'bun:test';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { sqlMap } from '@pkgs/sql-map-shared-ts/sql-map';
import {
  registerSqlMapCast,
  registerSqlMapFn,
  registerSqlMapOp,
  resetSqlMapRegistry,
} from '@pkgs/sql-map-shared-ts/sql-map-registry';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { useThrowingCrashHandlerForTests } from './sql-map-crash-handler';

useThrowingCrashHandlerForTests();

function registerSafetyTests(): void {
  describe('safety', () => {
    it('crashes on invalid identifiers', () => {
      expect(() => sqlMap({ select: ['id;drop'], from: 'users' })).toThrow();
      expect(() => sqlMap({ from: 'users--' })).toThrow();
    });

    it('crashes on unknown operators', () => {
      expect(() =>
        sqlMap({ select: ['id'], from: 'users', where: ['weird', 'a', 1] })
      ).toThrow('sqlMap: unknown operator');
    });

    it('crashes on empty insert / update and bad limit', () => {
      expect(() => sqlMap({ insertInto: 'users' })).toThrow(
        'sqlMap: insertInto requires values or select'
      );
      expect(() => sqlMap({ update: 'users', set: {} })).toThrow(
        'sqlMap: update requires set'
      );
      expect(() =>
        sqlMap({ select: ['id'], from: 'users', limit: -1 })
      ).toThrow();
      expect(() =>
        sqlMap({ select: ['id'], from: 'users', limit: 1.5 })
      ).toThrow();
      // An out-of-range sort direction is deliberately untyped: JSON.parse
      // yields unknown, and merging it onto the typed base hands the runtime
      // check a value the Query type would reject.
      const untypedOrder = JSON.parse('{"orderBy":[["id","sideways"]]}');
      expect(() =>
        sqlMap(Object.assign({ select: ['id'], from: 'users' }, untypedOrder))
      ).toThrow('sqlMap: bad sort dir');
    });
  });
}

function registerOrderConcatRegistryTests(): void {
  describe('order extras / concat / tuple / registry', () => {
    registerOrderByExtrasTest();
    registerConcatTupleIntervalTest();
    registerRegistryTest();
  });
}

function registerOrderByExtrasTest(): void {
  it('compiles orderBy with lower, nulls, and collate', () => {
    const q = sqlMap({
      select: ['id'],
      from: 'users',
      orderBy: [
        [['lower', 'username'], 'asc'],
        ['created_at', 'desc', { nulls: 'last' }],
        ['username', 'asc', { collate: 'NOCASE' }],
      ],
    });
    expect(q.text).toEqual(
      'SELECT id FROM users ORDER BY LOWER(username) ASC, created_at DESC NULLS LAST, username COLLATE NOCASE ASC'
    );
  });
}

function registerConcatTupleIntervalTest(): void {
  it('compiles ||, ->>, tuple, and interval', () => {
    const concat = sqlMap({
      select: ['id'],
      from: 't',
      where: ['like', 'name', ['||', ['param', 'pre'], '%']],
    });
    expect(concat.text).toEqual('SELECT id FROM t WHERE name LIKE $1 || $2');
    expect(concat.values).toEqual(['pre', '%']);

    const arrow = sqlMap({
      select: ['id'],
      from: 't',
      where: ['=', ['->>', 'data', 'region'], 'us'],
    });
    expect(arrow.text).toEqual('SELECT id FROM t WHERE data ->> $1 = $2');
    expect(arrow.values).toEqual(['region', 'us']);

    const tup = sqlMap({
      select: ['id'],
      from: 't',
      where: [
        '<',
        ['tuple', 'a', 'b'],
        { select: ['a', 'b'], from: 'c', where: ['=', 'id', 1] },
      ],
    });
    expect(tup.text).toEqual(
      'SELECT id FROM t WHERE (a, b) < (SELECT a, b FROM c WHERE id = $1)'
    );

    const iv = sqlMap({
      select: [['interval', '30 days']],
    });
    expect(iv.text).toEqual("SELECT INTERVAL '30 days'");
  });
}

function registerRegistryTest(): void {
  it('supports registerSqlMapFn/Op/Cast, statements, and reset', () => {
    registerCustomRegistryEntries();
    expectCustomFnAndUnionStatements();
    expectCustomDmlAndCastStatements();

    resetSqlMapRegistry();
    expect(() =>
      sqlMap({ select: ['id'], from: [['my_tvf', 1], 't'] })
    ).toThrow('sqlMap: unknown operator');
  });
}

function registerCustomRegistryEntries(): void {
  registerSqlMapFn('my_tvf');
  registerSqlMapOp('approx', (args, ctx) => {
    assert.equals(args.length, 1, 'approx');
    return sql<void>`approx(${ctx.compileExpr(args[0])})`;
  });
  registerSqlMapCast('cidr');
}

function expectCustomFnAndUnionStatements(): void {
  const tvf = sqlMap({
    select: ['id'],
    from: [['my_tvf', 1, 2], 't'],
  });
  expect(tvf.text).toEqual('SELECT id FROM MY_TVF($1, $2) AS t');
  expect(tvf.values).toEqual([1, 2]);

  const u = sqlMap({
    unionAll: [
      { select: ['id'], from: 'a' },
      { select: ['id'], from: 'b' },
    ],
    limit: 1,
  });
  expect(u.text).toEqual(
    '(SELECT id FROM a) UNION ALL (SELECT id FROM b) LIMIT $1'
  );
}

function expectCustomDmlAndCastStatements(): void {
  const del = sqlMap({
    deleteFrom: ['parts', 'ap'],
    where: ['=', 'ap.id', 9],
  });
  expect(del.text).toEqual('DELETE FROM parts AS ap WHERE ap.id = $1');

  const ins = sqlMap({
    insertInto: 'dest',
    columns: ['id', 'name'],
    select: ['id', 'name'],
    from: 'src',
    where: ['=', 'ok', true],
  });
  expect(ins.text).toEqual(
    'INSERT INTO dest (id, name) SELECT id, name FROM src WHERE ok = $1'
  );

  const recordset = sqlMap({
    select: ['id'],
    from: [
      ['jsonb_to_recordset', ['cast', '{}', 'jsonb']],
      'r',
      [
        ['id', 'text'],
        ['n', 'integer'],
      ],
    ],
  });
  expect(recordset.text).toEqual(
    'SELECT id FROM JSONB_TO_RECORDSET($1::jsonb) AS r (id text, n integer)'
  );

  const casted = sqlMap({
    select: [['cast', 'x', 'cidr']],
  });
  expect(casted.text).toEqual('SELECT $1::cidr');
}

describe('sqlMap safety and registry', () => {
  registerSafetyTests();
  registerOrderConcatRegistryTests();
});
