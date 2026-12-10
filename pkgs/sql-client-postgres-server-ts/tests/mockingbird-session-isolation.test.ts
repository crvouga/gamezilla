import { expect, test } from 'bun:test';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import sql from '@pkgs/sql-root-shared-ts/sql';

async function openCounter(): Promise<SqlClientImplMockingbirdPostgres> {
  const client = SqlClientImplMockingbirdPostgres.open();
  await client.connect();
  await client.run(sql`CREATE TABLE counter (id TEXT PRIMARY KEY, n INT)`);
  await client.run(sql`INSERT INTO counter (id, n) VALUES ('c', 0)`);
  return client;
}

async function readN(client: SqlClientImplMockingbirdPostgres) {
  const rows = await client.query(
    sql<{ n: number }>`SELECT n FROM counter WHERE id = 'c'`
  );
  return rows[0]?.n;
}

// regression: mockingbird-write-inside-other-read-only-snapshot
test("a write outside a transaction waits for another flow's read-only snapshot instead of running inside it", async () => {
  const client = await openCounter();
  try {
    let releaseRead: () => void = () => undefined;
    const readHeld = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    let readOpen: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => {
      readOpen = resolve;
    });
    const read = client.transaction(async (tx) => {
      const before = await tx.query(
        sql<{ n: number }>`SELECT n FROM counter WHERE id = 'c'`
      );
      readOpen();
      await readHeld;
      const after = await tx.query(
        sql<{ n: number }>`SELECT n FROM counter WHERE id = 'c'`
      );
      return [before[0]?.n, after[0]?.n];
    }, 'read-only-snapshot');
    await opened;
    const write = client.run(sql`UPDATE counter SET n = n + 1 WHERE id = 'c'`);
    releaseRead();
    expect(await read).toEqual([0, 0]);
    expect((await write).changes).toBe(1);
    expect(await readN(client)).toBe(1);
  } finally {
    await client.disconnect();
  }
});

test('a statement outside the transaction client still runs at once from inside that same transaction', async () => {
  const client = await openCounter();
  try {
    const seen = await client.transaction(async (tx) => {
      await tx.run(sql`UPDATE counter SET n = 5 WHERE id = 'c'`);
      return readN(client);
    });
    expect(seen).toBe(5);
    expect(await readN(client)).toBe(5);
  } finally {
    await client.disconnect();
  }
});
