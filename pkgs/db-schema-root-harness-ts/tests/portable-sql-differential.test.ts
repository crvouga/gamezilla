import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

function sqliteValue(sqlText: string): unknown {
  const db = new Database(':memory:');
  const row = db.query(sqlText).get() as { v: unknown } | null;
  return row?.v ?? null;
}

async function postgresValue(sqlText: string): Promise<unknown> {
  const harness = await createMockingbirdPostgresTestClient('portable-sql');
  try {
    const rows = await harness.sqlClient.query(raw<{ v: unknown }>(sqlText));
    return rows[0]?.v ?? null;
  } finally {
    await harness.close();
  }
}

describe('portable SQL diverges where the static rules say it does', () => {
  test('integer division is not the same value on SQLite and Postgres', async () => {
    const sqlite = sqliteValue('SELECT (5 / 2) AS v');
    const postgres = await postgresValue('SELECT (5 / 2) AS v');
    expect(sqlite).toBe(2);
    expect(Number(postgres)).toBe(2.5);
  });

  test('equality with NULL is unknown on both engines', async () => {
    expect(sqliteValue('SELECT (1 = NULL) AS v')).toBeNull();
    expect(await postgresValue('SELECT (1 = NULL) AS v')).toBeNull();
  });

  test('boolean true is 1 on SQLite and true on Postgres', async () => {
    expect(sqliteValue('SELECT (1 = 1) AS v')).toBe(1);
    expect(await postgresValue('SELECT (1 = 1) AS v')).toBe(true);
  });
});
