import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const DENIED_OFFLINE_EDIT = {
  mutations: [
    {
      id: 'denied-offline-edit',
      name: 'deniedChange',
      args: '{"value":2}',
      clientId: 'alice-phone',
      seq: 1,
      createdAt: '2026-09-01T12:00:00.000Z',
      originTraceparent: null,
    },
  ],
};

const verdictBatchSchema = z.object({ verdicts: z.array(z.unknown()) });

function openDenyingApp(db: SqlClient) {
  let runs = 0;
  let ids = 0;
  const deny = defineMutation({
    name: 'deniedChange',
    args: z.object({ value: z.number() }),
    async run() {
      runs += 1;
      throw new MutationError('not_granted', 'This change is not allowed.');
    },
  });
  const app = createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'alice-phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: {},
    mutations: mutationRegistry([deny]),
    now: () => 1_790_000_000_000,
    createId: () => `rejection-${++ids}`,
  });
  return { app, runs: () => runs };
}

async function postMutationBatch(
  app: ReturnType<typeof createSyncApp>,
  input: unknown
): Promise<{ verdicts: unknown[] }> {
  const response = await app.request('http://example.test/mutations', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(200);
  return verdictBatchSchema.parse(await response.json());
}

// regression: sync-rejected-retry-verdict
test('an identical retry retains the permanent rejection verdict', async () => {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    const { app, runs } = openDenyingApp(db);
    const first = await postMutationBatch(app, DENIED_OFFLINE_EDIT);
    expect(first.verdicts[0]).toMatchObject({
      status: 'rejected',
      code: 'not_granted',
    });
    const repeated = await postMutationBatch(app, DENIED_OFFLINE_EDIT);
    expect(repeated.verdicts).toEqual(first.verdicts);
    expect(runs()).toBe(1);
  } finally {
    await db.disconnect();
  }
});
