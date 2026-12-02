import { afterEach, expect, test } from 'bun:test';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql, { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import { SCHEMA_EPOCH } from '@pkgs/sync-engine-client-ts/local-schema';
import { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  authorLeaderboard,
  notesPage,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import type { ResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import type { PagedFeed } from '@pkgs/sync-engine-results-shared-ts/result-pages';
import { appendPage } from '@pkgs/sync-engine-results-shared-ts/result-pages';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

const openedWorlds: ResultWorld[] = [];

async function openWorld(
  ...args: Parameters<typeof openResultWorld>
): Promise<ResultWorld> {
  const world = await openResultWorld(...args);
  openedWorlds.push(world);
  return world;
}

afterEach(async () => {
  for (const world of openedWorlds.splice(0)) await world.dispose();
});

function valueOf<R>(state: QueryState<R>): R {
  if (state.availability !== 'available')
    throw new Error(`expected available, got ${state.availability}`);
  return state.value;
}

async function insertNote(w: ResultWorld, id: string, title: string) {
  const at = new Date(w.time.clock.now()).toISOString();
  await w.serverRun(
    sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at)
        VALUES (${id}, ${null}, ${title}, ${'body'}, ${'bob'}, ${at}, ${at})`
  );
}

test('pages of one ranking snapshot append and a page from a changed ranking restarts instead of mixing', async () => {
  const world = await openWorld();
  const w = world;
  const alice = await w.openClient({ actorId: 'alice' });
  for (const [id, title] of [
    ['n1', 'a'],
    ['n2', 'b'],
    ['n3', 'c'],
    ['n4', 'd'],
    ['n5', 'e'],
  ] as const)
    await insertNote(w, id, title);
  const first = alice.observe(notesPage, { cursor: null, size: 2 });
  await alice.settle();
  const head = valueOf(first.state());
  if (head.kind !== 'page') throw new Error('expected a page');
  let feed: PagedFeed<{ id: string; title: string }> | null = appendPage(
    null,
    head
  );
  const stable = alice.observe(notesPage, { cursor: head.next, size: 2 });
  await alice.settle();
  const second = valueOf(stable.state());
  if (second.kind !== 'page') throw new Error('expected a page');
  feed = appendPage(feed, second);
  expect(feed?.items.map((item) => item.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
  await insertNote(w, 'n0', '0');
  await w.serverNotify(['user:notes-all'], ['notes']);
  const changed = alice.observe(notesPage, { cursor: second.next, size: 2 });
  await alice.settle();
  const late = valueOf(changed.state());
  expect(late.kind).toBe('restart');
  expect(appendPage(feed, late)).toBeNull();
  first.stop();
  stable.stop();
  changed.stop();
});

test('a cache clear keeps every pending mutation and replays it after the results are gone', async () => {
  const world = await openWorld();
  const w = world;
  const alice = await w.openClient({ actorId: 'alice' });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  alice.link.offline();
  await alice.mutate(setNote, { id: 'n1', body: 'kept', folderId: null });
  await alice.settle();
  expect(await alice.engine.pendingMutationCount()).toBe(1);
  await alice.engine.clearLocalData({ reason: 'cache' });
  await alice.settle();
  expect(await alice.engine.pendingMutationCount()).toBe(1);
  alice.link.online();
  alice.engine.wakeUploads();
  await alice.settle();
  await alice.engine.refreshQueries();
  await alice.settle();
  expect(await alice.engine.pendingMutationCount()).toBe(0);
  expect(valueOf(total.state())).toBe(1);
  total.stop();
});

test('a local schema upgrade drops stored results but keeps and replays the durable pending mutations', async () => {
  const world = await openWorld();
  const w = world;
  const db = SqlClientImplBunSqlite.openMemory();
  const first = await w.openClient({ actorId: 'alice', db });
  const total = first.observe(notesTotal, {});
  await first.settle();
  total.stop();
  first.link.offline();
  await first.mutate(setNote, { id: 'n1', body: 'kept', folderId: null });
  await first.settle();
  await first.suspend();
  await db.run(unsafe(`PRAGMA user_version = ${(SCHEMA_EPOCH - 1) * 1000}`));
  await db.run(unsafe('DROP TABLE sync_engine_query_snapshots'));
  const second = await w.openClient({
    actorId: 'alice',
    db,
    startOffline: true,
  });
  expect(await second.engine.pendingMutationCount()).toBe(1);
  const stored = second.observe(notesTotal, {});
  await second.settle();
  expect(stored.state().availability).toBe('not_downloaded');
  second.link.online();
  second.engine.wakeUploads();
  await second.settle();
  await second.engine.refreshQueries();
  await second.settle();
  expect(await second.engine.pendingMutationCount()).toBe(0);
  expect(valueOf(stored.state())).toBe(1);
  stored.stop();
});

test('a database shared by two identities never shows one identity the other identity result', async () => {
  const world = await openWorld();
  const w = world;
  const db = SqlClientImplBunSqlite.openMemory();
  const alice = await w.openClient({ actorId: 'alice', db });
  await insertNote(w, 'n1', 'a');
  const mine = alice.observe(authorLeaderboard, { top: 3 });
  await alice.settle();
  expect(valueOf(mine.state()).total).toBe(1);
  mine.stop();
  await alice.suspend();
  const bob = await w.openClient({ actorId: 'bob', db, startOffline: true });
  const theirs = bob.observe(authorLeaderboard, { top: 3 });
  await bob.settle();
  expect(theirs.state().availability).toBe('not_downloaded');
  theirs.stop();
});
