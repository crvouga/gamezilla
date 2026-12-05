import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

const adapters = createHarnessAdapters({ seed: 1 });

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const PRIMARY_AUTH_PROVIDER = 'idp';
const EXTERNAL_USER_ID = 'user_ext_1';

async function migrateTables(db: SqlClient): Promise<void> {
  await reconcileSqliteSchema(db, registerTables([...AUTH_TABLES]));
}

async function openRepoFixture() {
  const sqlClient = SqlClientImplBunSqlite.open(':memory:');
  await sqlClient.connect();
  await migrateTables(sqlClient);
  const repo = new ExternalAccountRepository(sqlClient);
  await repo.insertUser({
    userId: USER_ID,
    now: adapters.clock.now,
    createId: adapters.createId,
  });
  return { sqlClient, repo };
}

async function readMetadata(
  db: SqlClient,
  provider: string,
  externalId: string
): Promise<unknown> {
  const rows = await db.query(sql<{ metadata: string }>`
    SELECT metadata
    FROM auth_external_accounts
    WHERE provider = ${provider}
      AND external_id = ${externalId}
  `);
  return JSON.parse(present(rows[0], 'rows[0]').metadata);
}

describe('ExternalAccountRepository metadata', () => {
  let sqlClient: SqlClient;
  let repo: ExternalAccountRepository;

  beforeEach(async () => {
    ({ sqlClient, repo } = await openRepoFixture());
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('upsertExternalAccount inserts and updates metadata', async () => {
    await repo.upsertExternalAccount({
      userId: USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      metadata: { email: 'a@example.com' },
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    expect(
      await repo.findUserIdByProviderExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(USER_ID);
    expect(
      await repo.readExternalAccountId(USER_ID, PRIMARY_AUTH_PROVIDER)
    ).toBe(EXTERNAL_USER_ID);

    await repo.upsertExternalAccount({
      userId: USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      metadata: { email: 'b@example.com' },
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    expect(
      await readMetadata(sqlClient, PRIMARY_AUTH_PROVIDER, EXTERNAL_USER_ID)
    ).toMatchObject({ email: 'b@example.com' });
  });
});

describe('ExternalAccountRepository provider rows', () => {
  let sqlClient: SqlClient;
  let repo: ExternalAccountRepository;

  beforeEach(async () => {
    ({ sqlClient, repo } = await openRepoFixture());
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('findUserIdByPrimaryAuthExternalId resolves primary provider rows', async () => {
    await sqlClient.run(sql<void>`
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
        ${USER_ID},
        ${PRIMARY_AUTH_PROVIDER},
        ${EXTERNAL_USER_ID},
        ${'{}'},
        ${new Date(adapters.clock.now()).toISOString()}
      )
    `);

    expect(
      await repo.findUserIdByPrimaryAuthExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(USER_ID);
  });

  test('enforces one provider row per user', async () => {
    await repo.upsertExternalAccount({
      userId: USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    await expect(
      repo.upsertExternalAccount({
        userId: USER_ID,
        provider: PRIMARY_AUTH_PROVIDER,
        externalId: 'user_ext_2',
        now: adapters.clock.now,
        createId: adapters.createId,
      })
    ).rejects.toThrow();
  });
});

describe('ExternalAccountRepository conflicts', () => {
  let sqlClient: SqlClient;
  let repo: ExternalAccountRepository;

  beforeEach(async () => {
    ({ sqlClient, repo } = await openRepoFixture());
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('upsertExternalAccount never reassigns user_id on conflict', async () => {
    await repo.insertUser({
      userId: OTHER_USER_ID,
      now: adapters.clock.now,
      createId: adapters.createId,
    });
    await repo.upsertExternalAccount({
      userId: USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      metadata: { email: 'owner@example.com' },
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    await repo.upsertExternalAccount({
      userId: OTHER_USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      metadata: { email: 'thief@example.com' },
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    expect(
      await repo.findUserIdByProviderExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(USER_ID);
    expect(
      await readMetadata(sqlClient, PRIMARY_AUTH_PROVIDER, EXTERNAL_USER_ID)
    ).toMatchObject({ email: 'owner@example.com' });
  });
});

describe('ExternalAccountRepository adoption', () => {
  let sqlClient: SqlClient;
  let repo: ExternalAccountRepository;

  beforeEach(async () => {
    ({ sqlClient, repo } = await openRepoFixture());
  });

  afterEach(async () => {
    await sqlClient.disconnect();
  });

  test('insertExternalAccountOrGet adopts existing owner', async () => {
    await repo.insertUser({
      userId: OTHER_USER_ID,
      now: adapters.clock.now,
      createId: adapters.createId,
    });
    await repo.insertExternalAccountOrGet({
      userId: USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    const adopted = await repo.insertExternalAccountOrGet({
      userId: OTHER_USER_ID,
      provider: PRIMARY_AUTH_PROVIDER,
      externalId: EXTERNAL_USER_ID,
      now: adapters.clock.now,
      createId: adapters.createId,
    });

    expect(adopted).toBe(USER_ID);
    expect(
      await repo.findUserIdByProviderExternalId(
        PRIMARY_AUTH_PROVIDER,
        EXTERNAL_USER_ID
      )
    ).toBe(USER_ID);
  });
});
