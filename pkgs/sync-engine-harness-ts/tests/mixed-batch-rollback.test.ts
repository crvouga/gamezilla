import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { pendingNote } from '@pkgs/sync-engine-harness-ts/mutations';
import { exampleAppSchema } from '@pkgs/sync-engine-harness-ts/schema';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

type SyncApp = ReturnType<typeof createSyncApp>;

const MixedVerdicts = z.object({
  verdicts: z.array(z.object({ status: z.string() })),
});

function openMixedApp(db: SqlClient, committed: string[][]): SyncApp {
  let id = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    onCommitted: async (captures) => {
      // regression: mutation-commit-host-work-capture
      committed.push(captures.flatMap((capture) => capture.ids['notes'] ?? []));
      expect(
        await db.query(sql<{ body: string }>`SELECT body FROM notes`)
      ).toEqual([{ body: 'bread' }]);
    },
    queries: {},
    mutations: mutationRegistry([pendingNote]),
    now: () => 1700000000000,
    createId: () => `batch-${++id}`,
  });
}

function mixedBatchBody(): string {
  return JSON.stringify({
    mutations: ['milk', 'refused', 'bread'].map((body, seq) => ({
      id: `change-${seq}`,
      name: pendingNote.name,
      args: JSON.stringify({ id: 'Groceries', title: 'Groceries', body }),
      clientId: 'phone',
      seq: seq + 1,
      createdAt: '2023-11-14T22:13:20.000Z',
      originTraceparent: null,
    })),
  });
}

async function expectMixedState(db: SqlClient): Promise<void> {
  expect(await db.query(sql<{ body: string }>`SELECT body FROM notes`)).toEqual(
    [{ body: 'bread' }]
  );
  expect(
    await db.query(
      sql<{
        status: string;
      }>`SELECT status FROM sync_engine_mutations_applied WHERE mutation_id = ${'change-1'}`
    )
  ).toEqual([{ status: 'rejected' }]);
  expect(
    await db.query(
      sql<{ code: string }>`SELECT code FROM sync_engine_write_rejections`
    )
  ).toEqual([{ code: 'REFUSED' }]);
}

test('a refused mutation rolls back its writes without discarding the other batch changes', async () => {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    for (const schema of [syncEngineServerSchema, exampleAppSchema])
      await reconcileSqliteSchema(db, schema);
    const committed: string[][] = [];
    const app = openMixedApp(db, committed);
    const response = await app.request('http://test/mutations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: mixedBatchBody(),
    });
    expect(response.status).toBe(200);
    expect(committed).toEqual([['Groceries', 'Groceries']]);
    const result = MixedVerdicts.parse(await response.json());
    expect(result.verdicts.map((verdict) => verdict.status)).toEqual([
      'applied',
      'rejected',
      'applied',
    ]);
    await expectMixedState(db);
  } finally {
    await db.disconnect();
  }
});
