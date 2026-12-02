import { describe, expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type {
  Mutation,
  MutationAuthorize,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const SERVER_NOW = Date.parse('2026-09-19T12:00:00.000Z');
const CLIENT_AT = '2026-09-19T08:00:00.000Z';

type Verdict = { readonly status: string; readonly code?: string | undefined };

const verdictBatchSchema = z.object({
  verdicts: z.array(
    z.object({ status: z.string(), code: z.string().optional() })
  ),
});

type Ran = Array<{ readonly args: unknown; readonly env: MutationEnv }>;

const pingArgs = z.object({ n: z.number() });

function pingMutation(
  ran: Ran,
  contentRulesTime?: Mutation<unknown>['contentRulesTime']
) {
  return defineMutation<{ readonly n: number }>({
    name: 'ping',
    args: pingArgs,
    ...(contentRulesTime === undefined ? {} : { contentRulesTime }),
    async run({ env }, args) {
      if (
        env.contentRules?.checkWrite('note', 'changed rule').allowed === false
      )
        throw new MutationError(
          'not_allowed',
          'This note is no longer allowed.'
        );
      ran.push({ args, env });
    },
  });
}

function hostApp(
  db: SqlClient,
  ping: ReturnType<typeof pingMutation>,
  authorize: MutationAuthorize | undefined
) {
  let id = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'actor',
      deviceId: 'device',
      accountId: null,
      isAnon: true,
    }),
    getSql: () => db,
    queries: {},
    mutations: mutationRegistry([ping]),
    now: () => SERVER_NOW,
    createId: () => `id-${++id}`,
    contentRulesAt: (atMs) => ({
      checkWrite: () => ({ allowed: atMs < SERVER_NOW }),
    }),
    ...(authorize === undefined ? {} : { authorizeMutation: authorize }),
  });
}

function mutationSender(app: ReturnType<typeof hostApp>) {
  let seq = 0;
  return async function send(name: string, args: unknown): Promise<Verdict> {
    seq += 1;
    const res = await app.request('http://test/mutations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
      },
      body: JSON.stringify({
        mutations: [
          {
            id: `m-${seq}`,
            name,
            args: JSON.stringify(args),
            clientId: 'client',
            seq,
            createdAt: CLIENT_AT,
            originTraceparent: null,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = verdictBatchSchema.parse(await res.json());
    return body.verdicts[0] ?? { status: 'missing' };
  };
}

async function openHost(
  authorize?: MutationAuthorize,
  contentRulesTime?: Mutation<unknown>['contentRulesTime']
) {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  const ran: Ran = [];
  const ping = pingMutation(ran, contentRulesTime);
  const app = hostApp(db, ping, authorize);
  return { send: mutationSender(app), ran };
}

describe('createSyncApp authorizeMutation', () => {
  test('a queued choice can require the rules at replay while keeping its original timestamp', async () => {
    const host = await openHost(undefined, 'replayed');
    expect(await host.send('ping', { n: 1 })).toMatchObject({
      status: 'rejected',
      code: 'not_allowed',
    });
    expect(host.ran).toEqual([]);
  });

  test('writes judged at their creation retain the rules that accepted them', async () => {
    const host = await openHost(undefined, 'created');
    expect((await host.send('ping', { n: 1 })).status).toBe('applied');
    expect(host.ran[0]?.env.now().toISOString()).toBe(CLIENT_AT);
  });

  test('without a hook every product mutation replays', async () => {
    const host = await openHost();
    expect((await host.send('ping', { n: 1 })).status).toBe('applied');
    expect(host.ran).toHaveLength(1);
  });
});

describe('createSyncApp authorizeMutation', () => {
  test('a MutationError from the hook rejects before the body runs', async () => {
    const seen: string[] = [];
    const host = await openHost(async ({ name, args }) => {
      seen.push(`${name}:${JSON.stringify(args)}`);
      if (pingArgs.parse(args).n > 1) {
        throw new MutationError('not_granted', 'denied by policy');
      }
    });
    expect((await host.send('ping', { n: 1 })).status).toBe('applied');
    expect(await host.send('ping', { n: 2 })).toMatchObject({
      status: 'rejected',
      code: 'not_granted',
    });
    expect(seen).toEqual(['ping:{"n":1}', 'ping:{"n":2}']);
    expect(host.ran.map((r) => r.args)).toEqual([{ n: 1 }]);
  });

  test('the hook sees the client timestamp on env and the host clock as serverNow', async () => {
    // regression: sync-server-clock-missing-from-body
    const seen: Array<{ readonly client: string; readonly server: number }> =
      [];
    const host = await openHost(async ({ env, serverNow }) => {
      seen.push({
        client: env.now().toISOString(),
        server: serverNow().getTime(),
      });
    });
    await host.send('ping', { n: 1 });
    expect(seen).toEqual([{ client: CLIENT_AT, server: SERVER_NOW }]);
    expect(host.ran[0]?.env.now().toISOString()).toBe(CLIENT_AT);
    expect(host.ran[0]?.env.serverNow?.().getTime()).toBe(SERVER_NOW);
  });

  test('framework bookkeeping mutations skip the hook', async () => {
    const seen: string[] = [];
    const host = await openHost(async ({ name }) => {
      seen.push(name);
      throw new MutationError('not_granted', 'deny everything');
    });
    const verdict = await host.send('acknowledgeWriteRejection', {
      mutationId: 'missing',
    });
    expect(seen).toEqual([]);
    expect(verdict.code).not.toBe('not_granted');
  });
});
