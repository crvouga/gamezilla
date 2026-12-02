import { expect, test } from 'bun:test';
import { createServer } from '@libs/app-root-server-ts/create-server';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { OBSERVATORY_TABLES } from '@libs/observatory-shared-ts/tables';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { appSubServers } from '@libs/runtime-server-ts/app-sub-servers';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { composeSubServers } from '@libs/sub-shared-ts/compose-server';
import { SYNTHETIC_POPULATION_TABLES } from '@libs/synthetic-population-shared-ts/tables';
import type { AuthProvider } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createRecordSecretStore } from '@pkgs/secret-store-shared-ts/record-secret-store';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ADMIN = '00000000-0000-4000-8000-000000001234';
const DEVICE = '00000000-0000-4000-8000-000000001235';
const AT = '2026-10-14T12:00:00.000Z';
const auth: AuthProvider = {
  signInMethods: [],
  revokeProviderToken: async () => 'rejected',
  server: {
    provider: 'idp',
    verifySessionToken: async (token) =>
      token === 'valid'
        ? {
            externalUserId: 'external-user',
            accountId: null,
            email: null,
            expiresAt: null,
            authenticatedAt: null,
          }
        : null,
    getUser: async () => null,
    deleteUser: async () => {},
  },
};

const noRooms: Parameters<typeof appSubServers>[0]['rooms'] = {
  read: () => Promise.reject(new Error('no rooms in this test')),
  setAvailability: () => Promise.reject(new Error('no rooms in this test')),
  send: () => Promise.reject(new Error('no rooms in this test')),
  disconnect: () => Promise.reject(new Error('no rooms in this test')),
  eraseIdentity: () => Promise.reject(new Error('no rooms in this test')),
};

type ConformanceDb = Awaited<ReturnType<typeof openConformanceDb>>;

async function openAdministrationDb(): Promise<ConformanceDb> {
  const db = await openConformanceDb([
    ...AUTH_TABLES,
    ...BILLING_TABLES,
    ...OBSERVATORY_TABLES,
    ...SYNTHETIC_POPULATION_TABLES,
  ]);
  await db.run(
    sql`INSERT INTO auth_users (id, created_at) VALUES (${ADMIN}, ${AT})`
  );
  await db.run(sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id, metadata, created_at)
      VALUES ('external-link', ${ADMIN}, 'idp', 'external-user', '{}', ${AT})`);
  return db;
}

function rosterSetter(db: ConformanceDb) {
  return (ids: readonly string[]) =>
    db.run(sql`INSERT INTO client_config (id,value,created_at,updated_at)
      VALUES ('permission_policy', ${JSON.stringify(permissionPolicyForAdmins(ids))}, ${AT}, ${AT})
      ON CONFLICT(id) DO UPDATE SET value = excluded.value`);
}

function administrationServerEnv(db: ConformanceDb): ServerEnv {
  const { clock, timers } = createHarnessClock({ startMs: Date.parse(AT) });
  let ids = 0;
  return {
    clock,
    timers,
    createId: () =>
      `00000000-0000-4000-9000-${String(++ids).padStart(12, '0')}`,
    random: () => 0.5,
    seed: 1n,
    openSqlClient: async () => db,
    events: null,
    kv: null,
    blob: new ObjectStoreImplInMemory(),
    billing: null,
    tts: null,
    llm: null,
    secrets: createRecordSecretStore({
      DATABASE_URL: 'postgresql://example.test/none',
      API_URL: 'https://api.example.test',
    }),
    auth: { provider: 'idp', create: async () => auth },
    moderation: shippedModerationRules(),
    protection: 'standard',
    adminAccountIds: [],
    serverUrl: 'https://api.example.test',
    skipDatabaseUrlPolicy: true,
    fetch: () => Promise.reject(new Error('unexpected egress')),
  };
}

async function expectAdminRoutesGatedBy(
  api: Awaited<ReturnType<typeof createServer>>,
  setRoster: ReturnType<typeof rosterSetter>
): Promise<void> {
  const read = (path: string, token: string, method = 'GET') =>
    api.request(path, {
      method,
      headers: { 'x-anon-id': DEVICE, authorization: `Bearer ${token}` },
    });
  await setRoster([ADMIN]);
  for (const path of [
    '/api/admin/observatory/live',
    '/api/admin/synthetic-population',
    '/api/admin/puzzle-management/sources/lichess',
  ]) {
    expect((await api.request(path)).status).toBe(401);
    expect((await read(path, 'expired')).status).toBe(401);
    expect((await read(path, 'valid')).status).toBe(403);
  }
  await setRoster([ADMIN]);
  expect((await read('/api/admin/observatory/live', 'valid')).status).toBe(200);
  await setRoster([]);
  expect((await read('/api/admin/observatory/live', 'valid')).status).toBe(403);
}

test('administration answers only a valid session holding the current admin grant', async () => {
  const db = await openAdministrationDb();
  try {
    const setRoster = rosterSetter(db);
    const api = await createServer(administrationServerEnv(db), {
      app: APP,
      servers: composeSubServers(
        appSubServers({ billing: null, rooms: noRooms })
      ),
    });
    await expectAdminRoutesGatedBy(api, setRoster);
  } finally {
    await db.disconnect();
  }
});
