import { expect, test } from 'bun:test';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  MAX_EXTERNAL_EVENT_ATTEMPTS,
  MAX_EXTERNAL_EVENT_BYTES,
  processExternalEvents,
  recordExternalEvent,
} from '@pkgs/sync-engine-server-ts/external-events';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

type World = {
  readonly db: SqlClient;
  readonly now: () => number;
  readonly createId: () => string;
  readonly advance: (ms: number) => void;
};

async function withWorld(body: (world: World) => Promise<void>): Promise<void> {
  let nowMs = Date.UTC(2026, 0, 1);
  let ids = 0;
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  try {
    await reconcileSqliteSchema(db, syncEngineServerSchema);
    await body({
      db,
      now: () => nowMs,
      createId: () => `id-${String((ids += 1))}`,
      advance: (ms) => {
        nowMs += ms;
      },
    });
  } finally {
    await db.disconnect();
  }
}

const event = (eventId: string, payload = '{}') => ({
  source: 'stripe',
  eventId,
  orderKey: null,
  payload,
});

test('an event is recorded once however many times the provider delivers it', async () =>
  withWorld(async (deps) => {
    expect(await recordExternalEvent(deps, event('e1'))).toBe('recorded');
    expect(await recordExternalEvent(deps, event('e1'))).toBe('duplicate');
    const seen: string[] = [];
    const first = await processExternalEvents(deps, 'stripe', async (e) => {
      seen.push(e.eventId);
      return { kind: 'done' };
    });
    expect(first.processed).toBe(1);
    const second = await processExternalEvents(deps, 'stripe', async (e) => {
      seen.push(e.eventId);
      return { kind: 'done' };
    });
    expect(second.processed).toBe(0);
    expect(seen).toEqual(['e1']);
  }));

test('a payload over the bound is refused before it is stored', async () =>
  withWorld(async (deps) => {
    const huge = 'x'.repeat(MAX_EXTERNAL_EVENT_BYTES + 1);
    expect(await recordExternalEvent(deps, event('big', huge))).toBe(
      'too_large'
    );
  }));

test('an early event is deferred until its prerequisite exists, then applied once', async () =>
  withWorld(async (deps) => {
    await recordExternalEvent(deps, event('early'));
    let linked = false;
    const handle = async () =>
      linked
        ? ({ kind: 'done' } as const)
        : ({ kind: 'defer', retryAfterMs: 5_000 } as const);
    expect(
      (await processExternalEvents(deps, 'stripe', handle)).processed
    ).toBe(0);
    deps.advance(1_000);
    expect(
      (await processExternalEvents(deps, 'stripe', handle)).processed
    ).toBe(0);
    linked = true;
    deps.advance(5_000);
    expect(
      (await processExternalEvents(deps, 'stripe', handle)).processed
    ).toBe(1);
  }));

test('a failing handler is retried with backoff and abandoned after bounded attempts', async () =>
  withWorld(async (deps) => {
    await recordExternalEvent(deps, event('bad'));
    let attempts = 0;
    const handle = async (): Promise<never> => {
      attempts += 1;
      throw new Error('boom');
    };
    for (let round = 0; round < MAX_EXTERNAL_EVENT_ATTEMPTS + 3; round += 1) {
      await processExternalEvents(deps, 'stripe', handle);
      deps.advance(24 * 60 * 60 * 1000);
    }
    expect(attempts).toBe(MAX_EXTERNAL_EVENT_ATTEMPTS);
    const rows = await deps.db.query(
      sql<{ status: string }>`SELECT status FROM sync_engine_external_events`
    );
    expect(rows[0]?.status).toBe('abandoned');
  }));

test('two workers claiming at once handle an event once', async () =>
  withWorld(async (deps) => {
    await recordExternalEvent(deps, event('race'));
    let handled = 0;
    const handle = async () => {
      handled += 1;
      return { kind: 'done' } as const;
    };
    await Promise.all([
      processExternalEvents(deps, 'stripe', handle),
      processExternalEvents(deps, 'stripe', handle),
    ]);
    expect(handled).toBe(1);
  }));
