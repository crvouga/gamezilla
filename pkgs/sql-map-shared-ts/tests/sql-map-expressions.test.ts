import { describe, expect, it } from 'bun:test';
import { sqlMap } from '@pkgs/sql-map-shared-ts/sql-map';
import { useThrowingCrashHandlerForTests } from './sql-map-crash-handler';

useThrowingCrashHandlerForTests();

function registerWithUnionLockingTests(): void {
  describe('with / union / locking', () => {
    it('compiles WITH CTE', () => {
      const q = sqlMap({
        with: [
          [
            'active',
            { select: ['id'], from: 'users', where: ['=', 'active', true] },
          ],
        ],
        select: ['id'],
        from: 'active',
      });
      expect(q.text).toEqual(
        'WITH active AS (SELECT id FROM users WHERE active = $1) SELECT id FROM active'
      );
      expect(q.values).toEqual([true]);
    });

    it('compiles UNION ALL', () => {
      const q = sqlMap({
        unionAll: [
          { select: ['id'], from: 'a' },
          { select: ['id'], from: 'b', where: ['=', 'x', 1] },
        ],
      });
      expect(q.text).toEqual(
        '(SELECT id FROM a) UNION ALL (SELECT id FROM b WHERE x = $1)'
      );
      expect(q.values).toEqual([1]);
    });

    registerLockingTests();
  });
}

function registerLockingTests(): void {
  it('compiles FOR UPDATE SKIP LOCKED', () => {
    const q = sqlMap({
      select: ['id'],
      from: 'jobs',
      where: ['=', 'done', false],
      forUpdate: true,
      skipLocked: true,
      limit: 1,
    });
    expect(q.text).toEqual(
      'SELECT id FROM jobs WHERE done = $1 LIMIT $2 FOR UPDATE SKIP LOCKED'
    );
    expect(q.values).toEqual([false, 1]);
  });

  it('crashes when mixing union kinds or skipLocked without forUpdate', () => {
    expect(() =>
      sqlMap({
        union: [
          { select: ['id'], from: 'a' },
          { select: ['id'], from: 'b' },
        ],
        unionAll: [
          { select: ['id'], from: 'a' },
          { select: ['id'], from: 'b' },
        ],
      })
    ).toThrow('sqlMap: cannot mix union and unionAll');
    expect(() =>
      sqlMap({ select: ['id'], from: 't', skipLocked: true })
    ).toThrow('sqlMap: skipLocked requires forUpdate');
  });
}

function registerPostgresHelperTests(): void {
  describe('postgres helper fns', () => {
    it('compiles advisory lock helpers', () => {
      const q = sqlMap({
        select: [[['pg_try_advisory_lock', ['cast', 42, 'bigint']], 'ok']],
      });
      expect(q.text).toEqual('SELECT PG_TRY_ADVISORY_LOCK($1::bigint) AS ok');
      expect(q.values).toEqual([42]);
    });
  });
}

function registerCaseTests(): void {
  describe('case', () => {
    it('compiles CASE WHEN THEN ELSE', () => {
      const q = sqlMap({
        update: 'spaces',
        set: {
          n: [
            'case',
            [
              [
                ['>', 'n', 0],
                ['-', 'n', 1],
              ],
            ],
            0,
          ],
        },
        where: ['=', 'id', 's1'],
      });
      expect(q.text).toEqual(
        'UPDATE spaces SET n = CASE WHEN n > $1 THEN n - $2 ELSE $3 END WHERE id = $4'
      );
      expect(q.values).toEqual([0, 1, 0, 's1']);
    });
  });
}

function registerParamTests(): void {
  describe('param', () => {
    it('binds a string scalar inside coalesce', () => {
      const q = sqlMap({
        update: 'invites',
        set: {
          accepted_at: ['coalesce', 'accepted_at', ['param', '2020-01-01']],
        },
        where: ['=', 'id', 'i1'],
      });
      expect(q.text).toEqual(
        'UPDATE invites SET accepted_at = COALESCE(accepted_at, $1) WHERE id = $2'
      );
      expect(q.values).toEqual(['2020-01-01', 'i1']);
    });
  });
}
describe('sqlMap expressions and locking', () => {
  registerWithUnionLockingTests();
  registerPostgresHelperTests();
  registerCaseTests();
  registerParamTests();
});
