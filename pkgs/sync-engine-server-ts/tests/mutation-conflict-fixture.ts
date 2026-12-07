import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const AT = '2026-11-15T16:33:00.605Z';
const UPLOAD = {
  mutations: [
    {
      id: 'save-1',
      name: 'save',
      args: '{}',
      clientId: 'phone',
      seq: 1,
      createdAt: AT,
      originTraceparent: null,
    },
  ],
};

const SYNC_TABLE_NAMES = Object.keys(syncEngineServerSchema._declared.tables);

async function clearSyncTables(db: SqlClient): Promise<void> {
  await db.transaction(async (tx) => {
    for (const table of SYNC_TABLE_NAMES) {
      await tx.run(sql`DELETE FROM ${ident(table)}`);
    }
  });
}

function wrapConflictingTransactions(
  db: SqlClient,
  nextFailure: () => unknown
): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (q) => db.query(q),
    run: (q) => db.run(q),
    prepare: (q) => db.prepare(q),
    transaction: (fn) =>
      db.transaction(async (tx) => {
        const failure = nextFailure();
        const value = await fn(tx);
        if (failure !== undefined) throw failure;
        return value;
      }),
  };
}

export async function conflictHost(
  failures: readonly unknown[],
  afterCommit?: () => Promise<void>,
  wrapClient = (client: SqlClient) => client
) {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  let currentFailures = failures;
  let attempts = 0;
  let committed = 0;
  let ids = 0;
  const wrapper = wrapConflictingTransactions(db, () => {
    const attempt = attempts++;
    return currentFailures[attempt];
  });
  const client = wrapClient(wrapper);
  const app = createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => client,
    queries: {},
    mutations: mutationRegistry([
      defineMutation({ name: 'save', args: z.object({}), async run() {} }),
    ]),
    now: () => Date.parse(AT),
    createId: () => `id-${++ids}`,
    onCommittedMutations: async () => {
      committed++;
      await afterCommit?.();
    },
  });
  app.onError((_error, c) => c.text('Internal Server Error', 500));
  return {
    db,
    attempts: () => attempts,
    committed: () => committed,
    reset: async (nextFailures: readonly unknown[]) => {
      currentFailures = nextFailures;
      attempts = 0;
      committed = 0;
      ids = 0;
      await clearSyncTables(db);
    },
    post: () =>
      app.request('http://example.test/mutations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
        },
        body: JSON.stringify(UPLOAD),
      }),
  };
}
