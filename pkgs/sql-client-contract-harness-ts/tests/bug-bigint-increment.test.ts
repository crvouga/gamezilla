import { describe, expect, test } from 'bun:test';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { dropTables } from './drop-tables';
import { ALWAYS_FACTORIES, openBackend } from './registry';
import type { BackendFactory } from './types';
import { assertWireSafeRows } from './wire-safety';

const INCREMENT_STEPS = ['1', 'CAST(1 AS BIGINT)'];

function incrementCases(): [BackendFactory, string][] {
  const cases: [BackendFactory, string][] = [];
  for (const factory of ALWAYS_FACTORIES) {
    for (const step of INCREMENT_STEPS) {
      cases.push([factory, step]);
    }
  }
  return cases;
}

describe('int8 counter upsert', () => {
  // regression: sql-int8-increment-bigint-mix
  test('`n + 1` and `n + CAST(1 AS BIGINT)` increment without mixing BigInt', async () => {
    for (const [factory, step] of incrementCases()) {
      const backend = await openBackend(factory);
      const table = `int8_seq_${backend.kind.replace(/-/g, '_')}`;
      try {
        const schema = registerTables([
          defineTable({
            domain: 'int8_seq',
            name: table,
            columns: { n: 'integer' },
          }),
        ]);
        if (backend.dialect === 'postgres') {
          await reconcilePostgresSchema(
            backend.client,
            schema,
            createPostgresDbScope('public'),
            { skipAdvisoryLock: true }
          );
        } else {
          await reconcileSqliteSchema(backend.client, schema);
        }
        const upsert = raw<{ n: number }>(
          `INSERT INTO ${table} (id, n) VALUES ('t', 1)
           ON CONFLICT (id) DO UPDATE SET n = ${table}.n + ${step}
           RETURNING n`
        );
        const seen: number[] = [];
        for (let i = 0; i < 3; i++) {
          const rows = await backend.client.query(upsert);
          assertWireSafeRows(rows, `${backend.name}:upsert-${String(i)}`);
          seen.push(Number(rows[0]?.n));
        }
        expect(seen, `${backend.name} n + ${step}`).toEqual([1, 2, 3]);
      } finally {
        await dropTables(backend.client, [table], backend.dialect);
        await backend.close();
      }
    }
  }, 120_000);
});
