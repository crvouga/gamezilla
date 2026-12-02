import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { pendingNote } from '@pkgs/sync-engine-harness-ts/mutations';
import { exampleAppSchema } from '@pkgs/sync-engine-harness-ts/schema';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import type { MutationRow } from '@pkgs/sync-engine-server-ts/replay-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { observeFinalSavepointSql } from './final-savepoint-sql';

export const NOW = 1700000000000;
export const AUTH = {
  actorId: 'alice',
  deviceId: 'phone',
  accountId: 'alice',
  isAnon: false,
};

export function noteRow(body: string, seq: number): MutationRow {
  return {
    id: `change-${seq}`,
    name: pendingNote.name,
    args: JSON.stringify({ id: `note-${seq}`, body }),
    clientId: 'phone',
    seq,
    createdAt: new Date(NOW).toISOString(),
    originTraceparent: null,
  };
}

async function reconcileFinalSavepointSchemas(raw: SqlClient): Promise<void> {
  for (const schema of [syncEngineServerSchema, exampleAppSchema]) {
    if (raw instanceof SqlClientImplMockingbirdPostgres)
      await reconcilePostgresSchema(raw, schema, raw.dbScope);
    else await reconcileSqliteSchema(raw, schema);
  }
}

function recordingPubSub(publications: unknown[]): PubSub {
  return {
    publish: async (_topic, payload) => {
      publications.push(payload);
    },
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
}

function createSavepointApp(db: SqlClient, publications: unknown[]) {
  let id = 0;
  const app = createSyncApp({
    resolveAuth: async () => AUTH,
    getSql: () => db,
    queries: {},
    mutations: mutationRegistry([pendingNote]),
    now: () => NOW,
    createId: () => `id-${++id}`,
    pubsub: recordingPubSub(publications),
    topicMap: { notes: { topics: () => ['user:alice'] } },
  });
  app.onError(() => new Response('Transaction failed', { status: 503 }));
  return app;
}

function sendMutations(
  app: ReturnType<typeof createSavepointApp>,
  mutations: readonly MutationRow[]
) {
  return app.request('http://test/mutations', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify({ mutations }),
  });
}

export async function openFinalSavepoint(
  driver: 'sqlite' | 'postgres' = 'sqlite'
) {
  const raw: SqlClient =
    driver === 'sqlite'
      ? SqlClientImplBunSqlite.open(':memory:')
      : SqlClientImplMockingbirdPostgres.open({ seed: 1 });
  await raw.connect();
  await reconcileFinalSavepointSchemas(raw);
  const observed = observeFinalSavepointSql(raw);
  const publications: unknown[] = [];
  const app = createSavepointApp(observed.db, publications);
  return {
    ...observed,
    publications,
    send: (mutations: readonly MutationRow[]) => sendMutations(app, mutations),
    notes: () =>
      raw.query(
        sql<{
          id: string;
          body: string;
        }>`SELECT id, body FROM notes ORDER BY id`
      ),
    markers: () =>
      raw.query(
        sql<{
          mutation_id: string;
          status: string;
        }>`SELECT mutation_id, status FROM sync_engine_mutations_applied ORDER BY mutation_id`
      ),
    rejections: () =>
      raw.query(
        sql<{
          mutation_id: string;
          code: string;
        }>`SELECT mutation_id, code FROM sync_engine_write_rejections ORDER BY mutation_id`
      ),
    observations: () =>
      raw.query(
        sql<{
          mutation_id: string;
        }>`SELECT mutation_id FROM sync_engine_observability_events ORDER BY mutation_id`
      ),
  };
}
