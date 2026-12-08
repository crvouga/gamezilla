import { expect, test } from 'bun:test';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';

async function runSerializableNestedTx(
  client: SqlClientImplMockingbirdPostgres
): Promise<{ readonly isolation: string | null; readonly count: number }> {
  return client.transaction(async (outer) => {
    const levelRows = await outer.query(
      raw<{ transaction_isolation: string }>(
        "SELECT current_setting('transaction_isolation') AS transaction_isolation"
      )
    );
    await outer.run(sql`INSERT INTO pg_parity_items (id) VALUES (${1})`);
    const count = await outer.transaction(async (inner) => {
      await inner.run(sql`INSERT INTO pg_parity_items (id) VALUES (${2})`);
      const rows = await inner.query(
        raw<{ n: number | string }>('SELECT COUNT(*) AS n FROM pg_parity_items')
      );
      return Number(rows[0]?.n ?? 0);
    });
    return {
      isolation: levelRows[0]?.transaction_isolation ?? null,
      count,
    };
  });
}

test('Mockingbird Postgres opens default transactions with SERIALIZABLE isolation and allows nested pass-through', async () => {
  const client = SqlClientImplMockingbirdPostgres.open();
  await client.connect();
  try {
    await client.run(raw('CREATE TABLE pg_parity_items (id INT)'));
    const result = await runSerializableNestedTx(client);
    expect(result.isolation).toBe('serializable');
    expect(result.count).toBe(2);
  } finally {
    await client.disconnect();
  }
});
