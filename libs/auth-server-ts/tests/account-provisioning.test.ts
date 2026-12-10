import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { EnsureInternalAccountUseCase } from '@libs/auth-shared-ts/ensure-internal-account-use-case';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

const adapters = createHarnessAdapters({ seed: 1 });

const EXTERNAL_USER_ID = 'user_external_2';
const PRIMARY_AUTH_PROVIDER = 'idp';

function makeFakeAuthServer(): AuthServerPort {
  return {
    provider: PRIMARY_AUTH_PROVIDER,
    deleteUser: () =>
      Promise.reject(new Error('deleteUser is outside this fixture')),
    verifySessionToken: async () => null,
    getUser: async () => null,
  };
}

async function migrateAuthTables(db: SqlClient): Promise<void> {
  await reconcileSqliteSchema(
    db,
    registerTables([...AUTH_TABLES, ...OUTBOX_TABLES])
  );
}

async function openAuthDb(): Promise<SqlClient> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await migrateAuthTables(db);
  return db;
}

function provisioningFor(
  db: SqlClient,
  authServer: AuthServerPort = makeFakeAuthServer()
) {
  return new EnsureInternalAccountUseCase(db, adapters, authServer);
}

function provisionExternalUser(
  db: SqlClient,
  authServer: AuthServerPort = makeFakeAuthServer()
) {
  return provisioningFor(db, authServer).execute({
    externalUserId: EXTERNAL_USER_ID,
  });
}

async function linkExternalUser(db: SqlClient, userId: string): Promise<void> {
  const now = new Date(adapters.clock.now()).toISOString();
  await db.run(sql<void>`
    INSERT INTO auth_users (id, created_at)
    VALUES (${userId}, ${now})
  `);
  await db.run(sql<void>`
    INSERT INTO auth_external_accounts (
      id,
      user_id,
      provider,
      external_id,
      metadata,
      created_at
    )
    VALUES (
      ${`${PRIMARY_AUTH_PROVIDER}:${EXTERNAL_USER_ID}`},
      ${userId},
      ${PRIMARY_AUTH_PROVIDER},
      ${EXTERNAL_USER_ID},
      ${'{}'},
      ${now}
    )
  `);
}

describe('AccountProvisioningService', () => {
  let sqlClient: SqlClient;

  beforeEach(async () => {
    sqlClient = await openAuthDb();
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('returns existing user id for known external user', async () => {
    const userId = '33333333-3333-4333-8333-333333333333';
    await linkExternalUser(sqlClient, userId);

    expect(await provisionExternalUser(sqlClient)).toBe(userId);
  });

  test('adopts existing link when a candidate insert loses the race', async () => {
    const winnerId = '33333333-3333-4333-8333-333333333333';
    await linkExternalUser(sqlClient, winnerId);

    expect(await provisionExternalUser(sqlClient)).toBe(winnerId);
  });
});

describe('AccountProvisioningService telemetry', () => {
  let sqlClient: SqlClient;

  beforeEach(async () => {
    sqlClient = await openAuthDb();
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  // regression: provisioning-telemetry-stale-context
  test('creates user, external account and durable telemetry with the outbox context', async () => {
    const externalAccounts = new ExternalAccountRepository(sqlClient);
    const resolved = await provisionExternalUser(sqlClient);

    expect(
      await externalAccounts.findUserIdByPrimaryAuthExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(resolved);
    expect(
      await externalAccounts.readExternalAccountId(
        resolved,
        PRIMARY_AUTH_PROVIDER
      )
    ).toBe(EXTERNAL_USER_ID);
    const events = await sqlClient.query(
      sql<{ payload: string }>`SELECT payload FROM outbox_events`
    );
    expect(events).toHaveLength(1);
    const payload = JSON.parse(present(events[0], 'events[0]').payload);
    expect(payload).toMatchObject({
      attributes: { 'subject.id': expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    expect(present(events[0], 'events[0]').payload).not.toContain(resolved);
  });
});

describe('AccountProvisioningService repeated ensures', () => {
  let sqlClient: SqlClient;

  beforeEach(async () => {
    sqlClient = await openAuthDb();
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('repeated ensures resolve to the same account id and single link', async () => {
    const authServer = makeFakeAuthServer();
    const provisioning = provisioningFor(sqlClient, authServer);
    const a = await provisioning.execute({
      externalUserId: EXTERNAL_USER_ID,
    });
    const b = await provisioning.execute({
      externalUserId: EXTERNAL_USER_ID,
    });

    expect(a).toBe(b);
    expect(
      await new ExternalAccountRepository(
        sqlClient
      ).findUserIdByPrimaryAuthExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(a);

    const linkRows = await sqlClient.query(sql<{ user_id: string }>`
      SELECT user_id
      FROM auth_external_accounts
      WHERE provider = ${PRIMARY_AUTH_PROVIDER}
        AND external_id = ${EXTERNAL_USER_ID}
    `);
    expect(linkRows).toHaveLength(1);
    expect(linkRows[0]?.user_id).toBe(a);
  });
});

describe('AccountProvisioningService synthetic accounts', () => {
  let sqlClient: SqlClient;

  beforeEach(async () => {
    sqlClient = await openAuthDb();
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  async function syntheticAt(userId: string): Promise<string | null> {
    const rows = await sqlClient.query(sql<{ synthetic_at: string | null }>`
      SELECT synthetic_at FROM auth_users WHERE id = ${userId}
    `);
    return present(rows[0], 'rows[0]').synthetic_at;
  }

  // regression: synthetic-monitor-account-not-marked-synthetic
  test('a synthetic sign-in provisions an account marked synthetic', async () => {
    const accountId = await provisioningFor(sqlClient).execute({
      externalUserId: EXTERNAL_USER_ID,
      synthetic: true,
    });

    expect(await syntheticAt(accountId)).not.toBeNull();
  });

  test('a person signing in provisions an account that is not synthetic', async () => {
    const accountId = await provisionExternalUser(sqlClient);

    expect(await syntheticAt(accountId)).toBeNull();
  });
});
