import { expect, test } from 'bun:test';
import { isPostgresTransientMigrateError } from '@libs/db-server-ts/migrate-transient-errors';

test.each([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  '57P01',
  '57P02',
  '57P03',
])('classifies Postgres disconnect %s as transient', (code) => {
  expect(
    isPostgresTransientMigrateError(
      Object.assign(new Error('query failed'), { code })
    )
  ).toBe(true);
});

test('recognizes uncoded disconnects and rejects authentication failures', () => {
  expect(
    isPostgresTransientMigrateError(
      new Error('Connection terminated unexpectedly')
    )
  ).toBe(true);
  expect(
    isPostgresTransientMigrateError(
      Object.assign(new Error('password authentication failed'), {
        code: '28P01',
      })
    )
  ).toBe(false);
});
