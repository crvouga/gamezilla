import { afterEach, expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  authorLeaderboard,
  guardedTotal,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import type { ResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

const openWorlds = new Set<ResultWorld>();

afterEach(async () => {
  for (const opened of [...openWorlds]) {
    openWorlds.delete(opened);
    await opened.dispose();
  }
});

async function open() {
  const opened = await openResultWorld();
  openWorlds.add(opened);
  return opened;
}

function valueOf<R>(state: QueryState<R>): R {
  if (state.availability !== 'available')
    throw new Error(`expected available, got ${state.availability}`);
  return state.value;
}

async function insertNote(w: ResultWorld, id: string, owner: string) {
  const at = new Date(w.time.clock.now()).toISOString();
  await w.serverRun(
    sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at)
        VALUES (${id}, ${null}, ${id}, ${'body'}, ${owner}, ${at}, ${at})`
  );
}

async function setGate(w: ResultWorld, owner: string) {
  const at = '2026-01-01T00:00:00.000Z';
  await w.serverRun(
    sql`INSERT INTO folders (id, title, owner_id, created_at, updated_at)
        VALUES (${'__auth_gate__'}, ${'gate'}, ${owner}, ${at}, ${at})
        ON CONFLICT (id) DO UPDATE SET owner_id = excluded.owner_id, deleted_at = NULL`
  );
}

test('an answer for a scope abandoned by a parameter change is dropped and never fills another scope', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  for (const [id, owner] of [
    ['a', 'p1'],
    ['b', 'p2'],
    ['c', 'p3'],
  ] as const)
    await insertNote(w, id, owner);
  alice.link.hold();
  const first = alice.observe(authorLeaderboard, { top: 1 });
  await alice.settle();
  first.stop();
  const second = alice.observe(authorLeaderboard, { top: 3 });
  await alice.settle();
  expect(alice.link.heldCount()).toBe(1);
  await alice.link.release();
  await alice.settle();
  expect(second.state().availability).not.toBe('available');
  await alice.link.release();
  expect(valueOf(second.state()).entries).toHaveLength(3);
  second.stop();
  alice.link.hold();
  const reopened = alice.observe(authorLeaderboard, { top: 1 });
  await alice.settle();
  expect(reopened.state().availability).toBe('not_downloaded');
  reopened.stop();
});

test('lost, duplicated and reordered pushes converge after reconciliation', async () => {
  const w = await open();
  const alice = await w.openClient({
    actorId: 'alice',
    reconcileIntervalMs: 30_000,
  });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  w.push.clearLog();
  for (const id of ['n1', 'n2', 'n3']) {
    await insertNote(w, id, 'bob');
    await w.serverNotify(['user:notes-all'], ['notes']);
  }
  expect(w.push.log().length).toBe(3);
  await w.push.deliverTwice(2);
  await w.push.deliver([0]);
  await alice.settle();
  w.time.clock.advance(31_000);
  await alice.settle();
  expect(valueOf(total.state())).toBe(3);
  total.stop();
});

test('a lost push alone is healed by the reconcile tick', async () => {
  const w = await open();
  const alice = await w.openClient({
    actorId: 'alice',
    reconcileIntervalMs: 10_000,
  });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  await insertNote(w, 'n1', 'bob');
  await w.serverNotify(['user:notes-all'], ['notes']);
  w.push.clearLog();
  expect(valueOf(total.state())).toBe(0);
  w.time.clock.advance(10_001);
  await alice.settle();
  expect(valueOf(total.state())).toBe(1);
  total.stop();
});

test('an offline restart after a long partition shows the persisted result, including a confirmed empty one', async () => {
  const w = await open();
  const db = SqlClientImplBunSqlite.openMemory();
  const first = await w.openClient({ actorId: 'alice', db });
  const board = first.observe(authorLeaderboard, { top: 5 });
  const total = first.observe(notesTotal, {});
  await first.settle();
  expect(valueOf(board.state()).entries).toEqual([]);
  board.stop();
  total.stop();
  await first.suspend();
  w.time.clock.advance(90 * 24 * 60 * 60 * 1000);
  await insertNote(w, 'n1', 'bob');
  const second = await w.openClient({
    actorId: 'alice',
    db,
    startOffline: true,
  });
  const reread = second.observe(authorLeaderboard, { top: 5 });
  expect(reread.state().availability).toBe('reading');
  await second.settle();
  const state = reread.state();
  if (state.availability !== 'available') throw new Error('expected available');
  expect(state.value).toEqual({ entries: [], total: 0, me: null });
  expect(state.freshness.status).toBe('stale');
  expect(reread.history().map((entry) => entry.availability)).not.toContain(
    'not_downloaded'
  );
  const never = second.observe(authorLeaderboard, { top: 7 });
  await second.settle();
  expect(never.state().availability).toBe('not_downloaded');
  reread.stop();
  never.stop();
});

test('an offline write waits beside an unchanged authoritative result and is never counted twice', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  alice.link.offline();
  await alice.mutate(setNote, { id: 'n1', body: 'offline', folderId: null });
  await alice.settle();
  const waiting = total.state();
  if (waiting.availability !== 'available')
    throw new Error('expected available');
  expect(waiting.value).toBe(0);
  expect(waiting.pendingWrites).toBe(1);
  alice.link.online();
  w.push.clearLog();
  alice.engine.wakeUploads();
  await alice.settle();
  await w.push.deliver();
  await alice.settle();
  await alice.engine.refreshQueries();
  await alice.settle();
  const settled = total.state();
  if (settled.availability !== 'available')
    throw new Error('expected available');
  expect(settled.value).toBe(1);
  expect(settled.pendingWrites).toBe(0);
  const rows = await w.server.db.query(
    sql<{ id: string }>`SELECT id FROM notes WHERE deleted_at IS NULL`
  );
  expect(rows).toHaveLength(1);
  total.stop();
});

test('an account switch leaves an in-flight answer unable to reach the next identity', async () => {
  const w = await open();
  await insertNote(w, 'n1', 'alice');
  const alice = await w.openClient({ actorId: 'alice' });
  alice.link.hold();
  const aliceBoard = alice.observe(authorLeaderboard, { top: 3 });
  await alice.settle();
  expect(alice.link.heldCount()).toBe(1);
  await alice.close();
  const bob = await w.openClient({ actorId: 'bob' });
  const bobBoard = bob.observe(authorLeaderboard, { top: 3 });
  await bob.settle();
  const mine = valueOf(bobBoard.state());
  expect(mine.me).toBeNull();
  expect(mine.entries.map((entry) => entry.id)).toEqual(['alice']);
  await alice.link.release();
  expect(valueOf(bobBoard.state())).toEqual(mine);
  aliceBoard.stop();
  bobBoard.stop();
});

test('an observed denial makes the cached result unavailable and a delayed answer cannot restore it', async () => {
  const w = await open();
  await setGate(w, 'alice');
  const alice = await w.openClient({ actorId: 'alice' });
  const guarded = alice.observe(guardedTotal, {});
  await alice.settle();
  expect(valueOf(guarded.state())).toBe(0);
  alice.link.hold();
  alice.engine.refreshQueries().catch(() => undefined);
  await alice.settle();
  expect(alice.link.heldCount()).toBe(1);
  await setGate(w, 'someone-else');
  alice.link.online();
  await alice.link.release();
  await alice.engine.refreshQueries();
  await alice.settle();
  expect(guarded.state().availability).toBe('denied');
  await setGate(w, 'alice');
  await alice.engine.refreshQueries();
  await alice.settle();
  expect(valueOf(guarded.state())).toBe(0);
  guarded.stop();
});

test('unsubscribing keeps a retained result while denial does not', async () => {
  const w = await open();
  await setGate(w, 'alice');
  const alice = await w.openClient({ actorId: 'alice' });
  const watch = alice.observe(guardedTotal, {});
  await alice.settle();
  watch.stop();
  await alice.settle();
  alice.link.offline();
  const again = alice.observe(guardedTotal, {});
  await alice.settle();
  expect(valueOf(again.state())).toBe(0);
  again.stop();
});

test('eviction leaves nothing that blocks a fresh download and conditional revalidation resumes afterwards', async () => {
  const w = await open();
  const db = SqlClientImplBunSqlite.openMemory();
  const alice = await w.openClient({
    actorId: 'alice',
    db,
    retention: { maxScopes: 1, maxBytes: 1024 * 1024 },
  });
  const one = alice.observe(authorLeaderboard, { top: 1 });
  await alice.settle();
  one.stop();
  const two = alice.observe(authorLeaderboard, { top: 2 });
  await alice.settle();
  two.stop();
  const log = alice.link.queryLog().length;
  const reopened = alice.observe(authorLeaderboard, { top: 1 });
  expect(reopened.state().availability).toBe('reading');
  await alice.settle();
  expect(alice.link.queryLog().slice(log)).toEqual(['authorLeaderboard']);
  expect(valueOf(reopened.state()).entries).toEqual([]);
  reopened.stop();
  const again = alice.observe(authorLeaderboard, { top: 1 });
  await alice.settle();
  await alice.engine.refreshQueries();
  expect(alice.link.queryLog().at(-1)).toBe('authorLeaderboard:conditional');
  again.stop();
});

// regression: result-observer-cached-by-hash
test('a corrupted stored result is downloaded again instead of being confirmed by its hash', async () => {
  const w = await open();
  const db = SqlClientImplBunSqlite.openMemory();
  const alice = await w.openClient({ actorId: 'alice', db });
  await insertNote(w, 'n1', 'bob');
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  expect(valueOf(total.state())).toBe(1);
  total.stop();
  await alice.suspend();
  await db.run(
    sql`UPDATE sync_engine_query_snapshots SET value = ${'7'} WHERE kind = 'result'`
  );
  const next = await w.openClient({ actorId: 'alice', db });
  const log = next.link.queryLog().length;
  const reread = next.observe(notesTotal, {});
  await next.settle();
  expect(next.link.queryLog()[log]).toBe('notesTotal');
  expect(valueOf(reread.state())).toBe(1);
  reread.stop();
});

class FailingReplacement {
  armed = true;
}

function failingClient(
  target: SqlClient,
  trip: FailingReplacement,
  transaction: SqlClient['transaction']
): SqlClient {
  return {
    connect: () => target.connect(),
    disconnect: () => target.disconnect(),
    query: (query) => target.query(query),
    prepare: (query) => target.prepare(query),
    run: async (query) => {
      if (
        trip.armed &&
        query.sql.includes('UPDATE sync_engine_query_snapshots SET')
      ) {
        trip.armed = false;
        throw new Error('disk I/O error while replacing the snapshot');
      }
      return target.run(query);
    },
    transaction,
  };
}

function failingTx(tx: SqlClient, trip: FailingReplacement): SqlClient {
  return failingClient(tx, trip, (fn) => tx.transaction(fn));
}

function failingDb(base: SqlClient, trip: FailingReplacement): SqlClient {
  return failingClient(base, trip, (fn) =>
    base.transaction((tx) => fn(failingTx(tx, trip)))
  );
}

test('a storage failure while replacing a snapshot leaves the previous complete snapshot readable', async () => {
  const w = await open();
  const trip = new FailingReplacement();
  trip.armed = false;
  const db = failingDb(SqlClientImplBunSqlite.openMemory(), trip);
  const alice = await w.openClient({ actorId: 'alice', db });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  expect(valueOf(total.state())).toBe(0);
  await insertNote(w, 'n1', 'bob');
  await w.serverNotify(['user:notes-all'], ['notes']);
  trip.armed = true;
  await w.push.deliver();
  await alice.settle();
  expect(valueOf(total.state())).toBe(0);
  await alice.engine.refreshQueries().catch(() => undefined);
  await alice.settle();
  expect(valueOf(total.state())).toBe(1);
  total.stop();
});
