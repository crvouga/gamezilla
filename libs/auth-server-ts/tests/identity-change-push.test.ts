import { expect, test } from 'bun:test';
import {
  AuthApiRoutes,
  IDENTITY_CHANGED_TABLES,
} from '@libs/auth-server-ts/auth-routes';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { ANON_ID_HEADER } from '@libs/auth-shared-ts/session-middleware';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { Hono } from 'hono';

const DEVICE = '11111111-1111-4111-8111-111111111111';

const SIGNED_IN: AuthServerPort = {
  provider: 'idp',
  verifySessionToken: async () => ({
    externalUserId: 'external-person',
    accountId: null,
    email: 'person@example.test',
    expiresAt: null,
    authenticatedAt: null,
    synthetic: true,
  }),
  getUser: async () => null,
  deleteUser: async () => {},
};

const SERVER_ONLY = new Set(['outbox_deliveries', 'outbox_events']);

const WRITE = /\b(?:INSERT\s+INTO|UPDATE(?!\s+SET\b)|DELETE\s+FROM)\s+(\w+)/gi;

function noting(db: SqlClient, written: Set<string>): SqlClient {
  const note = (query: Sql<unknown>) => {
    for (const match of query.sql.matchAll(WRITE))
      written.add(String(match[1]));
  };
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (query) => {
      note(query);
      return db.query(query);
    },
    run: (query) => {
      note(query);
      return db.run(query);
    },
    prepare: (query) => db.prepare(query),
    transaction: (run, mode) => db.transaction(run, mode),
  };
}

function recordingWrites(db: SqlClient, written: Set<string>): SqlClient {
  return {
    ...noting(db, written),
    transaction: (run, mode) =>
      db.transaction((tx) => run(noting(tx, written)), mode),
  };
}

// regression: identity-push-reloads-every-query
test('identity pushes name every table identity routes write', async () => {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileOutbox(db);
    await reconcileSqliteSchema(db, registerTables(AUTH_TABLES));
    const ports = createHarnessAdapters({ seed: 1 });
    const written = new Set<string>();
    const announced: (readonly string[])[] = [];
    const routes = new AuthApiRoutes(
      ports.clock,
      ports.createId,
      (_userIds, tables) => {
        announced.push(tables);
      }
    );
    const app = new Hono<ApiHonoEnv>()
      .use('*', async (c, next) => {
        c.set('sqlClient', recordingWrites(db, written));
        c.set('authServer', SIGNED_IN);
        await next();
      })
      .route('/api', routes.build());
    const post = async (path: string) =>
      (
        await app.request(`http://api.test${path}`, {
          method: 'POST',
          headers: {
            [ANON_ID_HEADER]: DEVICE,
            Authorization: 'Bearer session-token',
          },
          body: '{}',
        })
      ).status;

    expect(await post('/api/identity/anon/ensure')).toBe(200);
    expect(await post('/api/identity/refresh')).toBe(200);

    expect(announced).toEqual([
      IDENTITY_CHANGED_TABLES,
      IDENTITY_CHANGED_TABLES,
    ]);
    const visible = [...written].filter((table) => !SERVER_ONLY.has(table));
    expect(visible).toContain('auth_devices');
    expect(
      visible.filter((table) => !IDENTITY_CHANGED_TABLES.includes(table))
    ).toEqual([]);
  } finally {
    await db.disconnect();
  }
});
