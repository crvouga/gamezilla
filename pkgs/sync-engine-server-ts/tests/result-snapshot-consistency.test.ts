import { describe, expect, test } from 'bun:test';
import {
  retryingConflicts,
  timerBackoff,
} from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type {
  SqlClient,
  SqlTransactionMode,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { z } from 'zod';
import {
  insertGame,
  okResult,
  openGamesDb,
  openResultApp,
} from './result-query-fixture';

const standings = defineQuery({
  name: 'standings',
  result: z.object({ entries: z.number(), total: z.number() }),
});

const runner = implementQuery(standings, {
  async run({ db }) {
    const [entries] = await db.query(
      sql<{
        n: number;
      }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
    );
    const [total] = await db.query(
      sql<{
        n: number;
      }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
    );
    return { entries: Number(entries?.['n']), total: Number(total?.['n']) };
  },
});

type Trace = {
  readonly events: string[];
  readonly modes: (SqlTransactionMode | undefined)[];
};

function tracedDb(base: SqlClient, options: { readonly postgres: boolean }) {
  const trace: Trace = { events: [], modes: [] };
  let transactions = 0;
  const db = {
    connect: () => base.connect(),
    disconnect: () => base.disconnect(),
    prepare: base.prepare.bind(base),
    run: (query) => base.run(query),
    query: (query) => {
      trace.events.push('query:outside');
      return base.query(query);
    },
    transaction: async (fn, mode) => {
      transactions += 1;
      const id = transactions;
      trace.events.push(`begin:${String(id)}`);
      trace.modes.push(mode);
      const result = await base.transaction(async (tx) =>
        fn({
          connect: () => tx.connect(),
          disconnect: () => tx.disconnect(),
          prepare: tx.prepare.bind(tx),
          run: async (query) => {
            trace.events.push(`run:${query.text}`);
            return { changes: 0, lastInsertRowid: 0 };
          },
          query: (query) => {
            trace.events.push(`query:${String(id)}`);
            return tx.query(query);
          },
          transaction: tx.transaction.bind(tx),
        } satisfies SqlClient)
      );
      trace.events.push(`end:${String(id)}`);
      return result;
    },
    ...(options.postgres ? { dbScope: {} } : {}),
  } satisfies SqlClient;
  return { db, trace };
}

async function singleStatementSkipsTx(): Promise<void> {
  const base = await openGamesDb();
  await insertGame(base, 'g1', 'bob');
  const { db, trace } = tracedDb(base, { postgres: true });
  const single = implementQuery(standings, {
    singleStatement: true,
    async run({ db: qdb }) {
      const [row] = await qdb.query(
        sql<{ n: number }>`SELECT COUNT(*) AS n FROM games`
      );
      return { entries: Number(row?.['n']), total: Number(row?.['n']) };
    },
  });
  const { post } = openResultApp({
    db,
    contracts: [standings],
    runners: [single],
  });
  const ok = okResult((await post({ name: 'standings', params: {} })).response);
  expect(ok.result.value).toEqual({ entries: 1, total: 1 });
  expect(trace.events).toEqual(['query:outside']);

  const invalidSingle = implementQuery(standings, {
    singleStatement: true,
    async run(ctx, params) {
      return runner.run(ctx, params);
    },
  });
  const badApp = openResultApp({
    db,
    contracts: [standings],
    runners: [invalidSingle],
  });
  expect((await badApp.post({ name: 'standings', params: {} })).status).toBe(
    500
  );
}

describe('a result is computed from one snapshot', () => {
  test('every statement of one runner executes inside the same transaction', async () => {
    const base = await openGamesDb();
    await insertGame(base, 'g1', 'bob');
    const { db, trace } = tracedDb(base, { postgres: false });
    const { post } = openResultApp({
      db,
      contracts: [standings],
      runners: [runner],
    });
    const ok = okResult(
      (await post({ name: 'standings', params: {} })).response
    );
    expect(ok.result.value).toEqual({ entries: 1, total: 1 });
    expect(trace.events).toEqual(['begin:1', 'query:1', 'query:1', 'end:1']);
  });

  test('the read-only snapshot mode reaches transaction start through request wrappers', async () => {
    const base = await openGamesDb();
    const { db, trace } = tracedDb(base, { postgres: true });
    const wrapped = retryingConflicts(
      db,
      timerBackoff({ setTimeout: (fn) => fn(), random: () => 0 })
    );
    const { post } = openResultApp({
      db: wrapped,
      contracts: [standings],
      runners: [runner],
    });
    await post({ name: 'standings', params: {} });
    expect(trace.modes).toEqual(['read-only-snapshot']);
    expect(trace.events).toEqual(['begin:1', 'query:1', 'query:1', 'end:1']);
  });

  test(
    'a singleStatement runner skips transactions and refuses multiple queries',
    singleStatementSkipsTx
  );
});

describe('createSyncApp wiring', () => {
  test('a result contract without a runner is refused at startup', () => {
    expect(() =>
      createSyncApp({
        resolveAuth: async () => ({
          actorId: 'a',
          deviceId: 'd',
          accountId: null,
          isAnon: false,
        }),
        getSql: () => {
          throw new Error('unused');
        },
        queries: queryRegistry([standings]),
        mutations: mutationRegistry([]),
        now: () => 0,
        createId: () => 'id',
      })
    ).toThrow();
  });

  test('a runner for an unregistered contract is refused at startup', () => {
    expect(() =>
      createSyncApp({
        resolveAuth: async () => ({
          actorId: 'a',
          deviceId: 'd',
          accountId: null,
          isAnon: false,
        }),
        getSql: () => {
          throw new Error('unused');
        },
        queries: queryRegistry([]),
        queryRunners: resultRunnerRegistry([runner]),
        mutations: mutationRegistry([]),
        now: () => 0,
        createId: () => 'id',
      })
    ).toThrow();
  });
});
