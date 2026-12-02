import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { implementMutation } from '@pkgs/sync-engine-server-ts/implement-mutation';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const notify = defineMutation({
  name: 'notifyCustomer',
  execution: 'server',
  args: z.object({ to: z.string() }),
  result: z.object({ delivered: z.boolean() }),
});

const AT = '2026-01-01T00:00:00.000Z';

function upload(args: string, id = 'm1') {
  return {
    mutations: [
      {
        id,
        name: 'notifyCustomer',
        args,
        clientId: 'phone',
        seq: 1,
        createdAt: AT,
        originTraceparent: null,
      },
    ],
  };
}

function openHost(db: SqlClient, withExecutor: boolean) {
  const time = createHarnessClock({ startMs: Date.parse(AT) });
  const sent: string[] = [];
  const executors = mutationExecutorRegistry(
    withExecutor
      ? [
          implementMutation(notify, {
            execute: ({ operation }, { to }) =>
              operation.step('send', {
                run: async () => {
                  sent.push(to);
                  return { delivered: true };
                },
                result: z.object({ delivered: z.boolean() }),
              }),
          }),
        ]
      : []
  );
  const accepted: string[] = [];
  const app = createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => db,
    queries: queryRegistry([]),
    mutations: mutationRegistry([notify]),
    executors,
    onOperationsAccepted: () => {
      accepted.push('accepted');
    },
    now: time.clock.now,
    createId: (() => {
      let n = 0;
      return () => `id-${String((n += 1))}`;
    })(),
  });
  return { app, db, time, sent, accepted, executors };
}

type Host = ReturnType<typeof openHost>;

async function withHost(
  withExecutor: boolean,
  body: (host: Host) => Promise<void>
): Promise<void> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    await body(openHost(db, withExecutor));
  } finally {
    await db.disconnect();
  }
}

const jsonObjectSchema = z.record(z.string(), z.unknown());

const queryResponsesSchema = z.array(
  z.object({
    status: z.string(),
    result: z
      .object({
        value: z.object({ status: z.string(), result: z.unknown() }),
      })
      .optional(),
  })
);

async function post(
  app: ReturnType<typeof createSyncApp>,
  path: string,
  body: unknown
) {
  const res = await app.request(`http://test${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
    },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    json: jsonObjectSchema.parse(await res.json()),
  };
}

test('startup fails when a server-only mutation has no implementation', async () => {
  await expect(withHost(false, async () => undefined)).rejects.toThrow(
    /Server mutation notifyCustomer has no server implementation/
  );
});

async function drainWorker(host: Host): Promise<void> {
  const worker = createOperationWorker({
    db: host.db,
    mutations: mutationRegistry([notify]),
    executors: host.executors,
    now: host.time.clock.now,
    createId: () => 'token',
    timers: host.time.timers,
    workerId: 'w',
  });
  await worker.runDue();
}

async function readOperations(host: Host) {
  const read = await post(host.app, '/query', {
    queries: [
      { name: 'syncEngineOperation', params: { mutationId: 'm1' } },
      { name: 'syncEngineOperation', params: { mutationId: 'missing' } },
    ],
  });
  return queryResponsesSchema.parse(read.json['responses']);
}

test('an upload is acknowledged as accepted, executes later through the worker, and is queryable', async () =>
  withHost(true, async (host) => {
    const uploaded = await post(host.app, '/mutations', upload('{"to":"bob"}'));
    expect(uploaded.status).toBe(200);
    expect(uploaded.json['verdicts']).toEqual([
      { mutationId: 'm1', status: 'applied' },
    ]);
    expect(host.accepted).toEqual(['accepted']);
    expect(host.sent).toEqual([]);
    const again = await post(host.app, '/mutations', upload('{"to":"bob"}'));
    expect(again.json['verdicts']).toEqual([
      { mutationId: 'm1', status: 'applied' },
    ]);
    const conflict = await post(host.app, '/mutations', upload('{"to":"eve"}'));
    expect(conflict.json['verdicts']).toMatchObject([
      { status: 'rejected', code: 'OPERATION_IDENTITY_CONFLICT' },
    ]);
    await drainWorker(host);
    expect(host.sent).toEqual(['bob']);
    const [found, missing] = await readOperations(host);
    expect(found?.status).toBe('ok');
    expect(found?.result?.value).toMatchObject({
      status: 'succeeded',
      result: { delivered: true },
    });
    expect(missing).toEqual({ status: 'denied' });
  }));

test('malformed arguments are refused before anything is accepted', async () =>
  withHost(true, async (host) => {
    const uploaded = await post(
      host.app,
      '/mutations',
      upload('{"to":5}', 'bad')
    );
    expect(uploaded.json['verdicts']).toMatchObject([
      { mutationId: 'bad', status: 'rejected', code: 'INVALID_ARGS' },
    ]);
    expect(host.accepted).toEqual([]);
  }));
