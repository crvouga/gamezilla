import { afterEach, describe, expect, test } from 'bun:test';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { disconnectAll } from './harness-helpers';

const openClients: SqlClientImplMockingbirdSqlite[] = [];

afterEach(async () => {
  await disconnectAll(openClients);
});

async function openMem(): Promise<SqlClientImplMockingbirdSqlite> {
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  openClients.push(client);
  return client;
}

async function applyTables(
  client: SqlClient,
  tables: readonly TableDef[]
): Promise<void> {
  await reconcileSqliteSchema(client, registerTables(tables));
}

function registerIsolationTests(): void {
  test('instances are isolated', async () => {
    const alice = await openMem();
    const bob = await openMem();
    await applyTables(alice, [
      defineTable({ domain: 't', name: 't', columns: { name: 'text' } }),
    ]);
    await applyTables(bob, [
      defineTable({ domain: 't', name: 't', columns: { name: 'text' } }),
    ]);
    await alice.run(
      sql<void>`INSERT INTO t (id, name) VALUES (${'1'}, ${'alice'})`
    );
    await bob.run(
      sql<void>`INSERT INTO t (id, name) VALUES (${'1'}, ${'bob'})`
    );
    expect(
      await alice.query(
        raw<{ id: string; name: string }>('SELECT id, name FROM t')
      )
    ).toEqual([{ id: '1', name: 'alice' }]);
    expect(
      await bob.query(
        raw<{ id: string; name: string }>('SELECT id, name FROM t')
      )
    ).toEqual([{ id: '1', name: 'bob' }]);
  });

  test('disconnect then a new instance is empty', async () => {
    const first = SqlClientImplMockingbirdSqlite.open();
    await first.connect();
    await applyTables(first, [
      defineTable({ domain: 't', name: 't', columns: {} }),
    ]);
    await first.run(sql<void>`INSERT INTO t (id) VALUES (${'1'})`);
    await first.disconnect();

    const second = await openMem();
    await applyTables(second, [
      defineTable({ domain: 't', name: 't', columns: {} }),
    ]);
    expect(await second.query(raw<{ id: string }>('SELECT id FROM t'))).toEqual(
      []
    );
  });
}

function registerTransactionAndSnapshotTests(): void {
  test('overlapping transactions serialize without nested BEGIN', async () => {
    const client = await openMem();
    await applyTables(client, [
      defineTable({ domain: 't', name: 't', columns: { n: 'integer' } }),
    ]);
    const held = Promise.withResolvers<void>();
    const first = client.transaction(async (tx) => {
      await tx.run(sql<void>`INSERT INTO t (id, n) VALUES (${'1'}, ${1})`);
      await held.promise;
    });
    const second = client.transaction(async (tx) => {
      await tx.run(sql<void>`INSERT INTO t (id, n) VALUES (${'2'}, ${2})`);
    });
    held.resolve();
    await Promise.all([first, second]);
    const rows = await client.query(
      raw<{ id: string }>('SELECT id FROM t ORDER BY id')
    );
    expect(rows.map((row) => row.id)).toEqual(['1', '2']);
  });

  test('snapshot round-trips rows and user_version', async () => {
    const source = await openMem();
    await applyTables(source, [
      defineTable({ domain: 't', name: 't', columns: {} }),
    ]);
    await source.run(sql<void>`INSERT INTO t (id) VALUES (${'7'})`);
    await source.run(raw('PRAGMA user_version = 42'));
    const bytes = source.exportDatabaseBytes();

    const dest = await openMem();
    dest.importDatabaseBytes(bytes);
    expect(await dest.query(raw<{ id: string }>('SELECT id FROM t'))).toEqual([
      { id: '7' },
    ]);
    expect(
      await dest.query(raw<{ user_version: number }>('PRAGMA user_version'))
    ).toEqual([{ user_version: 42 }]);
  });
}

describe('SqlClientImplMockingbirdSqlite lifecycle', () => {
  registerIsolationTests();
  registerTransactionAndSnapshotTests();
});
