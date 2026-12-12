import { expect, test } from 'bun:test';
import { assertServerSqlAllowed } from '../src/driver';

test('refuses DROP COLUMN, DROP TABLE, and TRUNCATE before they can run', () => {
  expect(() => assertServerSqlAllowed('ALTER TABLE t DROP COLUMN c')).toThrow(
    /destructive SQL/
  );
  expect(() => assertServerSqlAllowed('DROP TABLE t')).toThrow(
    /destructive SQL/
  );
  expect(() => assertServerSqlAllowed('TRUNCATE t')).toThrow(/destructive SQL/);
});

test('allows a backfill update and DROP NOT NULL', () => {
  expect(() =>
    assertServerSqlAllowed('UPDATE t SET c = 1 WHERE c IS NULL')
  ).not.toThrow();
  expect(() =>
    assertServerSqlAllowed('ALTER TABLE t ALTER COLUMN c DROP NOT NULL')
  ).not.toThrow();
});
