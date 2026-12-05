import { expect, test } from 'bun:test';
import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import { registerAccountDeletionConsumers } from '@libs/auth-shared-ts/account-deletion-consumers';
import { deletedIdentity } from '@libs/auth-shared-ts/account-privacy';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

const vendorUsers = defineTable({
  domain: 'vendor',
  name: 'vendor_users',
  columns: { label: 'text' },
});
const vendorSchema = registerTables([vendorUsers]);

function vendorPort(erasableTables?: readonly string[]): AuthServerPort {
  return {
    provider: 'vendor',
    ...(erasableTables === undefined ? {} : { erasableTables }),
    verifySessionToken: () => Promise.resolve(null),
    getUser: () => Promise.resolve(null),
    deleteUser: async (externalUserId, tx) => {
      await tx.run(sql`DELETE FROM vendor_users WHERE id = ${externalUserId}`);
    },
  };
}

async function usersLeftAfterDeletion(
  port: AuthServerPort
): Promise<readonly string[]> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileOutbox(db);
    for (const schema of [vendorSchema, syncEngineServerSchema])
      await reconcileSqliteSchema(db, schema);
    await db.run(
      sql`INSERT INTO vendor_users (id, label) VALUES (${'alice-vendor-id'}, ${'alice'})`
    );
    const env = { now: () => new Date(0), createId: () => 'deletion' };
    await new Outbox({ tx: db, env }).send({
      id: 'deletion',
      message: deletedIdentity({ externalId: 'alice-vendor-id' }),
    });
    const consumerRegistry = new OutboxConsumerRegistry();
    registerAccountDeletionConsumers(consumerRegistry, port);
    await drainAndNotifyOutbox({
      db,
      clock: { now: () => 0 },
      createId: env.createId,
      objectStore: new ObjectStoreImplInMemory(),
      consumerRegistry,
    });
    const rows = await db.query(
      sql<{ id: string }>`SELECT id FROM vendor_users`
    );
    return rows.map((row) => row.id);
  } finally {
    await db.disconnect();
  }
}

// regression: account-erasure-refused-by-delivery-guard
test('a deleted account is erased from the provider tables its delivery declares', async () => {
  expect(await usersLeftAfterDeletion(vendorPort(['vendor_users']))).toEqual(
    []
  );
});

test('a delivery still cannot hard delete a table it did not declare', async () => {
  expect(await usersLeftAfterDeletion(vendorPort())).toEqual([
    'alice-vendor-id',
  ]);
});
