import { describe, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { wireCount } from '@pkgs/sync-engine-results-shared-ts/result-values';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { computedAsOf } from '@pkgs/sync-engine-shared-ts/result-query';
import { z } from 'zod';
import {
  insertGame,
  okResult,
  openGamesDb,
  openResultApp,
} from './result-query-fixture';

const gameTotal = defineQuery({
  name: 'gameTotal',
  result: z.number().int().min(0),
});

const totalRunner = implementQuery(gameTotal, {
  async run({ db }) {
    const [row] = await db.query(
      sql<{
        n: number;
      }>`SELECT COUNT(*) AS n FROM games WHERE deleted_at IS NULL`
    );
    return wireCount(row?.['n'] ?? 0);
  },
});

async function totalApp() {
  const db = await openGamesDb();
  const harness = openResultApp({
    db,
    contracts: [gameTotal],
    runners: [totalRunner],
  });
  return { db, ...harness };
}

const daily = defineQuery({
  name: 'daily',
  result: z.number(),
  period: (nowMs) => ({
    key: new Date(nowMs).toISOString().slice(0, 10),
    endsAtMs: nowMs + 1,
  }),
});

const dailyRunner = implementQuery(daily, {
  async run({ db }) {
    await db.query(sql`SELECT COUNT(*) FROM games`);
    return 4;
  },
});

async function emptyResultIsCompleteSnapshot() {
  const { post } = await totalApp();
  const { response } = await post({ name: 'gameTotal', params: {} });
  const ok = okResult(response);
  expect(ok.result).toEqual({
    value: 0,
    sources: ['games'],
    sourceAsOf: null,
    period: null,
  });
  expect(ok.checkpoint).toBe('1');
}

async function sameValueIsNotModified() {
  const { db, post } = await totalApp();
  const first = okResult(
    (await post({ name: 'gameTotal', params: {} })).response
  );
  const same = await post({
    name: 'gameTotal',
    params: {},
    lastHash: first.hash,
  });
  expect(same.response).toEqual({ status: 'not_modified' });
  await insertGame(db, 'g1', 'bob');
  const changed = await post({
    name: 'gameTotal',
    params: {},
    lastHash: first.hash,
  });
  const ok = okResult(changed.response);
  expect(ok.result.value).toBe(1);
  expect(ok.hash).not.toBe(first.hash);
}

async function softDeletedSourceRowLeavesTotal() {
  const { db, post } = await totalApp();
  await insertGame(db, 'g1', 'bob');
  await insertGame(db, 'g2', 'bob', { deleted: '2026-01-01T00:00:00.000Z' });
  const ok = okResult((await post({ name: 'gameTotal', params: {} })).response);
  expect(ok.result.value).toBe(1);
}

async function asOfComputedResultReportsCurrency() {
  const lagging = defineQuery({ name: 'lagging', result: z.number() });
  const runner = implementQuery(lagging, {
    async run({ db }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      return computedAsOf(3, Date.UTC(2025, 11, 31));
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [lagging],
    runners: [runner],
  });
  const ok = okResult((await post({ name: 'lagging', params: {} })).response);
  expect(ok.result.value).toBe(3);
  expect(ok.result.sourceAsOf).toBe('2025-12-31T00:00:00.000Z');
}

async function unknownInvalidOrUnauthorizedIsDenied() {
  const guarded = defineQuery({
    name: 'guarded',
    params: z.object({ id: z.string().min(1) }),
    result: z.number(),
  });
  const runner = implementQuery(guarded, {
    async authorize(_ctx, { id }) {
      return id === 'mine';
    },
    async run({ db }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      return 1;
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [guarded],
    runners: [runner],
  });
  expect((await post({ name: 'missing', params: {} })).response.status).toBe(
    'denied'
  );
  expect(
    (await post({ name: 'guarded', params: { id: '' } })).response.status
  ).toBe('denied');
  expect(
    (await post({ name: 'guarded', params: { id: 'theirs' } })).response.status
  ).toBe('denied');
  expect(
    (await post({ name: 'guarded', params: { id: 'mine' } })).response.status
  ).toBe('ok');
}

async function actorComesFromSession() {
  const mine = defineQuery({ name: 'mine', result: z.string() });
  const runner = implementQuery(mine, {
    async run({ db, env }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      return env.actorId;
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [mine],
    runners: [runner],
    actorId: 'session-actor',
  });
  const ok = okResult(
    (await post({ name: 'mine', params: { actorId: 'forged' } })).response
  );
  expect(ok.result.value).toBe('session-actor');
}

async function anonymousDeniedUnlessAllowed() {
  const open = defineQuery({ name: 'open', result: z.number() });
  const body = async ({
    db,
  }: {
    db: { query: (q: ReturnType<typeof sql>) => Promise<unknown[]> };
  }) => {
    await db.query(sql`SELECT COUNT(*) FROM games`);
    return 1;
  };
  const closed = implementQuery(open, { run: body });
  const anon = openResultApp({
    db: await openGamesDb(),
    contracts: [open],
    runners: [closed],
    actorId: '',
  });
  expect((await anon.post({ name: 'open', params: {} })).response.status).toBe(
    'denied'
  );
  const allowed = openResultApp({
    db: await openGamesDb(),
    contracts: [open],
    runners: [implementQuery(open, { allowAnon: true, run: body })],
    actorId: '',
  });
  expect(
    (await allowed.post({ name: 'open', params: {} })).response.status
  ).toBe('ok');
}

async function otherResultVersionIsTold() {
  const v2 = defineQuery({
    name: 'versioned',
    version: 2,
    result: z.number(),
  });
  const runner = implementQuery(v2, {
    async run({ db }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      return 1;
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [v2],
    runners: [runner],
  });
  expect(
    (await post({ name: 'versioned', params: {}, version: 1 })).response
  ).toEqual({
    status: 'unsupported',
    supportedVersion: 2,
  });
  expect(
    (await post({ name: 'versioned', params: {}, version: 2 })).response.status
  ).toBe('ok');
  expect((await post({ name: 'versioned', params: {} })).response.status).toBe(
    'ok'
  );
}

async function matchingPeriodIsStamped() {
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [daily],
    runners: [dailyRunner],
  });
  const ok = okResult(
    (await post({ name: 'daily', params: {}, period: '2026-01-01' })).response
  );
  expect(ok.result.period).toBe('2026-01-01');
}

async function otherPeriodIsAskedToRetry() {
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [daily],
    runners: [dailyRunner],
  });
  const retry = await post({
    name: 'daily',
    params: {},
    period: '2025-12-31',
    supportsRetryableErrors: true,
  });
  expect(retry.response).toEqual({
    status: 'retry_later',
    code: 'period_mismatch',
    retryAfterMs: 1000,
  });
  const unsupported = await post({
    name: 'daily',
    params: {},
    period: '2025-12-31',
  });
  expect(unsupported.status).toBe(500);
}

async function valueRejectedBySchemaIsServerFault() {
  const wrong = defineQuery({ name: 'wrong', result: z.number() });
  const runner = implementQuery(wrong, {
    async run({ db }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      // A string where the schema expects a number, as untyped data delivers it.
      return JSON.parse('"not a number"');
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [wrong],
    runners: [runner],
  });
  expect((await post({ name: 'wrong', params: {} })).status).toBe(500);
}

async function valueOverByteBoundIsServerFault() {
  const big = defineQuery({ name: 'big', result: z.string(), maxBytes: 8 });
  const runner = implementQuery(big, {
    async run({ db }) {
      await db.query(sql`SELECT COUNT(*) FROM games`);
      return 'x'.repeat(64);
    },
  });
  const { post } = openResultApp({
    db: await openGamesDb(),
    contracts: [big],
    runners: [runner],
  });
  expect((await post({ name: 'big', params: {} })).status).toBe(500);
}

async function previousProtocolIsToldToUpgrade() {
  const { app } = await totalApp();
  const res = await app.request('http://test/query', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-sync-protocol': '3' },
    body: JSON.stringify({ queries: [{ name: 'gameTotal', params: {} }] }),
  });
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({
    error: 'auth',
    reason: 'upgrade_required',
  });
}

describe('result query responses', () => {
  test(
    'an empty result is a complete snapshot that names its source tables',
    emptyResultIsCompleteSnapshot
  );

  test(
    'the same value is not_modified and any change is a new snapshot',
    sameValueIsNotModified
  );

  test(
    'a soft-deleted source row leaves the total',
    softDeletedSourceRowLeavesTotal
  );

  test(
    'an as-of computed result reports how current its inputs are',
    asOfComputedResultReportsCurrency
  );

  test(
    'unknown names, invalid params and failed authorization are denied',
    unknownInvalidOrUnauthorizedIsDenied
  );

  test(
    'the actor comes from the session, not from the request',
    actorComesFromSession
  );

  test(
    'an anonymous session is denied unless the runner allows anonymous reads',
    anonymousDeniedUnlessAllowed
  );
});

describe('result versions and periods', () => {
  test(
    'a client on another result version is told which version is served',
    otherResultVersionIsTold
  );

  test('a matching period is stamped on the snapshot', matchingPeriodIsStamped);

  test(
    'a client in another period is asked to retry shortly, not served the wrong period',
    otherPeriodIsAskedToRetry
  );
});

describe('result validation and bounds', () => {
  test(
    'a value its schema rejects is a server fault, never sent',
    valueRejectedBySchemaIsServerFault
  );

  test(
    'a value over its byte bound is a server fault',
    valueOverByteBoundIsServerFault
  );
});

describe('protocol gate', () => {
  test(
    'a previous protocol version is told to upgrade',
    previousProtocolIsToldToUpgrade
  );
});
