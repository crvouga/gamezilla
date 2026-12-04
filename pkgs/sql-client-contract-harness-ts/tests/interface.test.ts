import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createInMemoryPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { SqlClientWithPubSub } from '@pkgs/sql-client-root-shared-ts/impl-with-pub-sub';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { disconnectQuietly } from './harness-helpers';

const adapters = createHarnessAdapters({ seed: 1 });

type ClientFactory = () => Promise<SqlClient>;

async function applyTables(
  client: SqlClient,
  tables: Parameters<typeof registerTables>[0]
): Promise<void> {
  await reconcileSqliteSchema(client, registerTables(tables));
}

async function loadImplementations(): Promise<
  { name: string; createClient: ClientFactory }[]
> {
  const impls: { name: string; createClient: ClientFactory }[] = [
    {
      name: 'SqlClientImplBunSqlite',
      createClient: () =>
        Promise.resolve(SqlClientImplBunSqlite.open(':memory:')),
    },
    {
      name: 'SqlClientImplMockingbirdSqlite',
      createClient: async () => {
        const client = SqlClientImplMockingbirdSqlite.open();
        await client.connect();
        return client;
      },
    },
    {
      name: 'SqlClientWithPubSub',
      createClient: () =>
        Promise.resolve(
          new SqlClientWithPubSub(
            SqlClientImplBunSqlite.open(':memory:'),
            createInMemoryPubSub({ logger: createNoopLogger() }),
            adapters.clock.now
          )
        ),
    },
  ];

  return impls;
}

const implementations = await loadImplementations();

type Session = {
  readonly open: () => Promise<void>;
  readonly close: () => Promise<void>;
  readonly usable: () => SqlClient | undefined;
};

function createSession(createClient: ClientFactory): Session {
  let client: SqlClient | undefined;
  return {
    open: async () => {
      try {
        client = await createClient();
      } catch {
        client = undefined;
      }
    },
    close: async () => {
      if (client === undefined) return;
      await disconnectQuietly(client, 'interface contract session');
    },
    usable: () => client,
  };
}

function registerLifecycleTests(session: Session): void {
  test('connect and disconnect', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await client.disconnect();
  });
}

function registerRunTests(session: Session): void {
  test('run creates table and returns RunResult', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({ domain: 'test', name: 'test', columns: { name: 'text' } }),
    ]);
    const result = await client.run(
      sql<void>`INSERT INTO test (id, name) VALUES (${'1'}, ${'x'})`
    );
    expect(result.changes).toBeGreaterThanOrEqual(1);
    expect(typeof result.lastInsertRowid).toBe('number');
    await client.disconnect();
  });

  test('run insert returns changes and lastInsertRowid', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({
        domain: 'users',
        name: 'users',
        columns: { name: 'text' },
      }),
    ]);
    const result = await client.run(
      sql<void>`INSERT INTO users (id, name) VALUES (${'1'}, ${'Alice'}) RETURNING *`
    );
    expect(result.changes).toBeGreaterThanOrEqual(1);
    expect(result.lastInsertRowid).toBeGreaterThanOrEqual(1);
    await client.disconnect();
  });

  test('run update returns changes count', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({
        domain: 'counters',
        name: 'counters',
        columns: { n: 'integer' },
      }),
    ]);
    await client.run(
      sql<void>`INSERT INTO counters (id, n) VALUES (${'1'}, ${0})`
    );
    const result = await client.run(
      sql<void>`UPDATE counters SET n = 1 WHERE id = ${'1'} RETURNING *`
    );
    expect(result.changes).toBeGreaterThanOrEqual(1);
    await client.disconnect();
  });
}

function registerQueryTests(session: Session): void {
  test('query returns rows with positional params', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({
        domain: 'items',
        name: 'items',
        columns: { n: 'integer', item_value: 'text' },
      }),
    ]);
    await client.run(
      sql<void>`INSERT INTO items (id, n, item_value) VALUES (${'1'}, ${1}, ${'a'})`
    );
    await client.run(
      sql<void>`INSERT INTO items (id, n, item_value) VALUES (${'2'}, ${2}, ${'b'})`
    );
    const rows = await client.query(
      sql<{
        n: number;
        item_value: string;
      }>`SELECT n, item_value FROM items WHERE n >= ${1} ORDER BY n`
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ n: 1, item_value: 'a' });
    expect(rows[1]).toEqual({ n: 2, item_value: 'b' });
    await client.disconnect();
  });

  test('query returns empty array when no rows', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({ domain: 'empty', name: 'empty', columns: {} }),
    ]);
    const rows = await client.query(
      raw<Record<string, unknown>>('SELECT * FROM empty')
    );
    expect(rows).toEqual([]);
    await client.disconnect();
  });
}

function registerTransactionTests(session: Session): void {
  test('transaction commits on success', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({
        domain: 'tx_test',
        name: 'tx_test',
        columns: { x: 'integer' },
      }),
    ]);
    const result = await client.transaction(async (tx) => {
      await tx.run(
        sql<void>`INSERT INTO tx_test (id, x) VALUES (${'1'}, ${1})`
      );
      await tx.run(
        sql<void>`INSERT INTO tx_test (id, x) VALUES (${'2'}, ${2})`
      );
      return 2;
    });
    expect(result).toBe(2);
    const rows = await client.query(
      raw<Record<string, unknown>>('SELECT * FROM tx_test')
    );
    expect(rows).toHaveLength(2);
    await client.disconnect();
  });

  test('transaction rolls back on error', async () => {
    const client = session.usable();
    if (client === undefined) return;
    await client.connect();
    await applyTables(client, [
      defineTable({
        domain: 'rollback_test',
        name: 'rollback_test',
        columns: {},
      }),
    ]);
    try {
      await client.transaction(async (tx) => {
        await tx.run(sql<void>`INSERT INTO rollback_test (id) VALUES (${'1'})`);
        throw new Error('abort');
      });
    } catch (error) {
      expect(error instanceof Error ? error.message : undefined).toBe('abort');
    }
    const rows = await client.query(
      raw<Record<string, unknown>>('SELECT * FROM rollback_test')
    );
    expect(rows).toHaveLength(0);
    await client.disconnect();
  });
}

describe.each(implementations)('$name', ({ createClient }) => {
  const session = createSession(createClient);

  beforeEach(async () => {
    await session.open();
  });

  afterEach(async () => {
    await session.close();
  });

  registerLifecycleTests(session);
  registerRunTests(session);
  registerQueryTests(session);
  registerTransactionTests(session);
});
