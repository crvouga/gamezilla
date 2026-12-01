import { afterEach, expect, test } from 'bun:test';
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

let db: SqlClient | undefined;

afterEach(async () => {
  await db?.disconnect();
  db = undefined;
});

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

async function open(withExecutor: boolean) {
  db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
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
    getSql: () => db!,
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
  return { app, time, sent, accepted, executors };
}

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
    json: (await res.json()) as Record<string, unknown>,
  };
}

test('startup fails when a server-only mutation has no implementation', async () => {
  await expect(open(false)).rejects.toThrow(
    /Server mutation notifyCustomer has no server implementation/
  );
});

test('an upload is acknowledged as accepted, executes later through the worker, and is queryable', async () => {
  const host = await open(true);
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
  const worker = createOperationWorker({
    db: db!,
    mutations: mutationRegistry([notify]),
    executors: host.executors,
    now: host.time.clock.now,
    createId: () => 'token',
    timers: host.time.timers,
    workerId: 'w',
  });
  await worker.runDue();
  expect(host.sent).toEqual(['bob']);
  const read = await post(host.app, '/query', {
    queries: [
      { name: 'syncEngineOperation', params: { mutationId: 'm1' } },
      { name: 'syncEngineOperation', params: { mutationId: 'missing' } },
    ],
  });
  const [found, missing] = read.json['responses'] as {
    status: string;
    result?: { value: { status: string; result: unknown } };
  }[];
  expect(found?.status).toBe('ok');
  expect(found?.result?.value).toMatchObject({
    status: 'succeeded',
    result: { delivered: true },
  });
  expect(missing).toEqual({ status: 'denied' });
});

test('malformed arguments are refused before anything is accepted', async () => {
  const host = await open(true);
  const uploaded = await post(
    host.app,
    '/mutations',
    upload('{"to":5}', 'bad')
  );
  expect(uploaded.json['verdicts']).toMatchObject([
    { mutationId: 'bad', status: 'rejected', code: 'INVALID_ARGS' },
  ]);
  expect(host.accepted).toEqual([]);
});
