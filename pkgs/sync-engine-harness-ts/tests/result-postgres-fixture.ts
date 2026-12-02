import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { exampleLocalSchema } from '@pkgs/sync-engine-harness-ts/local-schema';
import { openHarnessSqliteServer } from '@pkgs/sync-engine-harness-ts/open-harness-sqlite';
import { exampleQueryRegistry } from '@pkgs/sync-engine-harness-ts/registries';
import { requiredValue } from '@pkgs/sync-engine-harness-ts/required-value';
import { exampleResultRunners } from '@pkgs/sync-engine-harness-ts/result-runners';
import { exampleAppSchema } from '@pkgs/sync-engine-harness-ts/schema';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const QUERY_RESPONSE_STATUSES: readonly string[] = [
  'ok',
  'unsupported',
  'retry_later',
  'not_modified',
  'denied',
];

function isQueryResponseWire(value: unknown): value is QueryResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof value.status === 'string' &&
    QUERY_RESPONSE_STATUSES.includes(value.status)
  );
}

const QueryBatchWire = z.object({
  responses: z.array(z.custom<QueryResponse>(isQueryResponseWire)),
});

export async function openPostgresWorld(): Promise<SqlClient> {
  const client = SqlClientImplMockingbirdPostgres.open({ seed: 1 });
  await client.connect();
  await reconcilePostgresSchema(client, exampleAppSchema, client.dbScope, {
    skipAdvisoryLock: true,
  });
  return client;
}

export async function openSqliteWorld(): Promise<{
  readonly db: SqlClient;
  readonly close: () => Promise<void>;
}> {
  const bundle = await openHarnessSqliteServer(exampleLocalSchema);
  return { db: bundle.sqlClient, close: () => bundle.close() };
}

export type WorldRow = {
  readonly id: string;
  readonly owner: string;
  readonly createdAt: string;
  readonly deletedAt?: string;
};

export async function insertNotes(
  db: SqlClient,
  rows: readonly WorldRow[]
): Promise<void> {
  for (const row of rows)
    await db.run(
      sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at, deleted_at)
          VALUES (${row.id}, ${null}, ${row.id}, ${'body'}, ${row.owner}, ${row.createdAt}, ${row.createdAt}, ${row.deletedAt ?? null})`
    );
}

export function resultApp(db: SqlClient, actorId: string, nowMs: number) {
  let checkpoint = 0;
  const app = createSyncApp({
    resolveAuth: async () => ({
      actorId,
      deviceId: 'device',
      accountId: actorId,
      isAnon: false,
    }),
    getSql: () => db,
    queries: exampleQueryRegistry,
    queryRunners: exampleResultRunners,
    mutations: mutationRegistry([]),
    now: () => nowMs,
    createId: () => 'id',
    nextCheckpoint: () => String(++checkpoint),
  });
  return async (
    name: string,
    params: Record<string, unknown> = {}
  ): Promise<QueryResponse> => {
    const res = await app.request('http://test/query', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: JSON.stringify({ queries: [{ name, params }] }),
    });
    const body = QueryBatchWire.parse(await res.json());
    return requiredValue(body.responses[0], 'query batch response');
  };
}

export function resultValue(response: QueryResponse): unknown {
  if (response.status !== 'ok' || !('result' in response))
    throw new Error(`expected a result snapshot, got ${response.status}`);
  return response.result.value;
}
