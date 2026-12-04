import { describe, expect, test } from 'bun:test';
import { ComposedDatabaseSeeder } from '@pkgs/db-migrate-shared-ts/composed-database-seeder';
import type {
  DatabaseSeeder,
  DatabaseSeederContext,
} from '@pkgs/db-migrate-shared-ts/database-seeder';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

const unusedSqlClient: SqlClient = {
  connect: () => Promise.reject(new Error('no connection expected')),
  disconnect: () => Promise.reject(new Error('no disconnect expected')),
  query: () => Promise.reject(new Error('no read expected')),
  run: () => Promise.reject(new Error('no write expected')),
  transaction: () => Promise.reject(new Error('no transaction expected')),
  prepare: () => {
    throw new Error('no prepare expected');
  },
};

const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => silentLogger,
};

function fakeCtx(): DatabaseSeederContext {
  return { sqlClient: unusedSqlClient, logger: silentLogger };
}

describe('ComposedDatabaseSeeder', () => {
  test('runs registered seeders in registration order', async () => {
    const order: string[] = [];
    const make = (id: string): DatabaseSeeder => ({
      async seed() {
        order.push(id);
      },
    });

    const composed = new ComposedDatabaseSeeder()
      .register(make('a'))
      .register(make('b'))
      .register(make('c'));

    await composed.seed(fakeCtx());
    expect(order).toEqual(['a', 'b', 'c']);
  });

  test('no-ops when nothing is registered', async () => {
    await new ComposedDatabaseSeeder().seed(fakeCtx());
  });
});
