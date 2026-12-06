import { expect, test } from 'bun:test';
import { snapshotStep } from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-database';

test('a commit stores the database and a read does not', () => {
  expect(snapshotStep('BEGIN', 0)).toEqual({ depth: 1, store: false });
  expect(snapshotStep('INSERT INTO t VALUES (1)', 1)).toEqual({
    depth: 1,
    store: false,
  });
  expect(snapshotStep('COMMIT', 1)).toEqual({ depth: 0, store: true });
  expect(snapshotStep('SELECT id FROM t', 0)).toEqual({
    depth: 0,
    store: false,
  });
  expect(snapshotStep('CREATE TABLE t (id TEXT)', 0)).toEqual({
    depth: 0,
    store: true,
  });
  expect(snapshotStep('PRAGMA user_version = 3', 0)).toEqual({
    depth: 0,
    store: true,
  });
  expect(snapshotStep('PRAGMA table_info(t)', 0)).toEqual({
    depth: 0,
    store: false,
  });
});

test('a savepoint release stores only the outer transaction', () => {
  expect(snapshotStep('SAVEPOINT inner', 1)).toEqual({
    depth: 2,
    store: false,
  });
  expect(snapshotStep('RELEASE inner', 2)).toEqual({ depth: 1, store: false });
  expect(snapshotStep('ROLLBACK TO inner', 2)).toEqual({
    depth: 2,
    store: false,
  });
  expect(snapshotStep('ROLLBACK', 2)).toEqual({ depth: 0, store: false });
});
