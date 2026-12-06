import { expect, test } from 'bun:test';
import {
  type EnsurePgStatStatementsDb,
  ensurePgStatStatements,
} from '@libs/runtime-server-ts/ensure-pg-stat-statements';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

test('creates pg_stat_statements in public when absent and available', async () => {
  const executed: string[] = [];
  const db: EnsurePgStatStatementsDb = {
    query: (statement) => {
      executed.push(statement.sql.trim());
      if (statement.sql.includes('FROM pg_extension')) {
        return Promise.resolve([{ present: false }]);
      }
      if (statement.sql.includes('FROM pg_available_extensions')) {
        return Promise.resolve([{ present: true }]);
      }
      return Promise.resolve([]);
    },
    run: (statement) => {
      executed.push(statement.sql.trim());
      return Promise.resolve();
    },
  };

  await ensurePgStatStatements({
    sqlClient: db,
    dbScope: createPostgresDbScope('public'),
    logger: createNoopLogger(),
  });

  expect(
    executed.some((text) =>
      text.includes(
        'CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA public'
      )
    )
  ).toBe(true);
});

test('skips creating pg_stat_statements when already installed', async () => {
  const executed: string[] = [];
  const db: EnsurePgStatStatementsDb = {
    query: (statement) => {
      executed.push(statement.sql.trim());
      return Promise.resolve([{ present: true }]);
    },
    run: (statement) => {
      executed.push(statement.sql.trim());
      return Promise.resolve();
    },
  };

  await ensurePgStatStatements({
    sqlClient: db,
    dbScope: createPostgresDbScope('public'),
    logger: createNoopLogger(),
  });

  expect(executed).toHaveLength(1);
  expect(executed[0]).toContain('FROM pg_extension');
});

test('skips creating pg_stat_statements when unavailable or on non-public schema', async () => {
  const executed: string[] = [];
  const db: EnsurePgStatStatementsDb = {
    query: (statement) => {
      executed.push(statement.sql.trim());
      return Promise.resolve([{ present: false }]);
    },
    run: (statement) => {
      executed.push(statement.sql.trim());
      return Promise.resolve();
    },
  };

  await ensurePgStatStatements({
    sqlClient: db,
    dbScope: createPostgresDbScope('isolated_test'),
    logger: createNoopLogger(),
  });
  expect(executed).toEqual([]);

  await ensurePgStatStatements({
    sqlClient: db,
    dbScope: createPostgresDbScope('public'),
    logger: createNoopLogger(),
  });
  expect(executed.some((text) => text.includes('CREATE EXTENSION'))).toBe(
    false
  );
});

test('logs warning without failing reconciliation when extension creation is denied', async () => {
  const db: EnsurePgStatStatementsDb = {
    query: (statement) => {
      if (statement.sql.includes('FROM pg_extension')) {
        return Promise.resolve([{ present: false }]);
      }
      return Promise.resolve([{ present: true }]);
    },
    run: () =>
      Promise.reject(
        new Error('permission denied to create extension "pg_stat_statements"')
      ),
  };

  await expect(
    ensurePgStatStatements({
      sqlClient: db,
      dbScope: createPostgresDbScope('public'),
      logger: createNoopLogger(),
    })
  ).resolves.toBeUndefined();
});
