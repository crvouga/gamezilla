import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';

const dataDir = mkdtempSync(join(tmpdir(), 'pg-pipeline-'));
const pg = await startMockingbirdPostgres({
  port: await freePostgresPort(),
  dataDir,
});

afterAll(async () => {
  await pg.stop();
});

test('openPgClient enables wire-protocol pipelining when requested on unpinned public connections and handles concurrent reads and transactions safely', async () => {
  const { client, sqlClient } = await openPgClient({
    connectionString: pg.url,
    dbScope: createPostgresDbScope('public'),
    skipDefaultPublicPin: true,
    clientOptions: {
      pipeline: true,
    },
  });
  try {
    expect(client.pipeline).toBe(true);
    const rows = await Promise.all(
      Array.from({ length: 16 }, (_, i) =>
        sqlClient.query(sql<{ n: number }>`SELECT ${i + 1} AS n`)
      )
    );
    expect(rows.map((r) => Number(r[0]?.n))).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 1)
    );

    const [txA, txB] = await Promise.all([
      sqlClient.transaction(async (tx) => {
        const [r1, r2] = await Promise.all([
          tx.query(sql<{ n: number }>`SELECT 101 AS n`),
          tx.query(sql<{ n: number }>`SELECT 102 AS n`),
        ]);
        return [Number(r1[0]?.n), Number(r2[0]?.n)];
      }, 'read-only-snapshot'),
      sqlClient.transaction(async (tx) => {
        const r = await tx.query(sql<{ n: number }>`SELECT 201 AS n`);
        return [Number(r[0]?.n)];
      }, 'read-only-snapshot'),
    ]);
    expect(txA).toEqual([101, 102]);
    expect(txB).toEqual([201]);
  } finally {
    await sqlClient.disconnect();
  }
});
