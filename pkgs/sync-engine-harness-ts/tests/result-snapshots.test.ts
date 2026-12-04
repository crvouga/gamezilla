import { afterEach, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { setNote } from '@pkgs/sync-engine-harness-ts/mutations';
import {
  authorLeaderboard,
  folderSummary,
  notesByDay,
  notesToday,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import type {
  ResultWorld,
  WorldClient,
} from '@pkgs/sync-engine-harness-ts/result-world';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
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

async function open(startMs?: number) {
  return openWorld(startMs === undefined ? {} : { startMs });
}

function valueOf<R>(state: QueryState<R>): R {
  if (state.availability !== 'available')
    throw new Error(`expected available, got ${state.availability}`);
  return state.value;
}

async function insertNote(
  w: ResultWorld,
  id: string,
  owner: string,
  extra: { readonly folder?: string; readonly createdAt?: string } = {}
) {
  const at = extra.createdAt ?? new Date(w.time.clock.now()).toISOString();
  await w.serverRun(
    sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at)
        VALUES (${id}, ${extra.folder ?? null}, ${id}, ${'body'}, ${owner}, ${at}, ${at})`
  );
}

async function softDeleteNote(w: ResultWorld, id: string) {
  const at = new Date(w.time.clock.now()).toISOString();
  await w.serverRun(
    sql`UPDATE notes SET deleted_at = ${at}, updated_at = ${at} WHERE id = ${id}`
  );
}

async function wake(w: ResultWorld, client: WorldClient, tables = ['notes']) {
  w.push.clearLog();
  await w.serverNotify(['user:notes-all'], tables);
  await w.push.deliver();
  await client.settle();
}

test('a summary follows its source tables even when the output names none of them', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  await w.serverRun(
    sql`INSERT INTO folders (id, title, owner_id, created_at, updated_at) VALUES (${'f1'}, ${'Inbox'}, ${'alice'}, ${'2026-01-01T00:00:00.000Z'}, ${'2026-01-01T00:00:00.000Z'})`
  );
  const watch = alice.observe(folderSummary, { folderId: 'f1' });
  await alice.settle();
  expect(valueOf(watch.state())).toEqual({
    title: 'Inbox',
    notes: 0,
    characters: 0,
  });
  await w.serverRun(
    sql`UPDATE folders SET title = ${'Renamed'}, updated_at = ${'2026-01-02T00:00:00.000Z'} WHERE id = ${'f1'}`
  );
  await wake(w, alice, ['folders']);
  expect(valueOf(watch.state()).title).toBe('Renamed');
  await insertNote(w, 'n1', 'alice', { folder: 'f1' });
  await wake(w, alice);
  expect(valueOf(watch.state())).toEqual({
    title: 'Renamed',
    notes: 1,
    characters: 4,
  });
  watch.stop();
});

test('a grouped series gains and loses buckets as its source rows change', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  const watch = alice.observe(notesByDay, {});
  await alice.settle();
  expect(valueOf(watch.state())).toEqual({ buckets: [] });
  await insertNote(w, 'a', 'bob', { createdAt: '2026-01-01T10:00:00.000Z' });
  await insertNote(w, 'b', 'bob', { createdAt: '2026-01-01T11:00:00.000Z' });
  await insertNote(w, 'c', 'bob', { createdAt: '2026-01-03T09:00:00.000Z' });
  await wake(w, alice);
  expect(valueOf(watch.state()).buckets).toEqual([
    { day: '2026-01-01', notes: 2 },
    { day: '2026-01-03', notes: 1 },
  ]);
  await softDeleteNote(w, 'c');
  await wake(w, alice);
  expect(valueOf(watch.state()).buckets).toEqual([
    { day: '2026-01-01', notes: 2 },
  ]);
  watch.stop();
});

test('a leaderboard shows a newcomer displacing a player without deleting either entity', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  await insertNote(w, 'n1', 'p1');
  await insertNote(w, 'n2', 'p1');
  await insertNote(w, 'n3', 'p2');
  const board = alice.observe(authorLeaderboard, { top: 2 });
  const local = alice.engine.watch(
    sql<{
      id: string;
    }>`SELECT id FROM notes WHERE deleted_at IS NULL ORDER BY id`
  );
  const stopLocal = local.subscribe(() => undefined);
  await alice.settle();
  expect(valueOf(board.state()).entries.map((entry) => entry.id)).toEqual([
    'p1',
    'p2',
  ]);
  for (const id of ['x1', 'x2']) await insertNote(w, id, 'p3');
  await insertNote(w, 'x3', 'p3');
  await wake(w, alice);
  const after = valueOf(board.state());
  expect(
    after.entries.map((entry) => [entry.id, entry.rank, entry.score])
  ).toEqual([
    ['p3', 1, 3],
    ['p1', 2, 2],
  ]);
  expect(after.total).toBe(3);
  expect(local.getHydrated()).toBe(true);
  stopLocal();
  board.stop();
});

test('ties share a rank and every correction re-ranks from the source rows', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  for (const [id, owner] of [
    ['a1', 'a'],
    ['a2', 'a'],
    ['b1', 'b'],
    ['b2', 'b'],
    ['c1', 'c'],
  ] as const)
    await insertNote(w, id, owner);
  const board = alice.observe(authorLeaderboard, { top: 10 });
  await alice.settle();
  const ranks = () =>
    valueOf(board.state()).entries.map(
      (entry) => `${entry.id}:${String(entry.rank)}:${String(entry.score)}`
    );
  expect(ranks()).toEqual(['a:1:2', 'b:1:2', 'c:3:1']);
  await softDeleteNote(w, 'b2');
  await wake(w, alice);
  expect(ranks()).toEqual(['a:1:2', 'b:2:1', 'c:2:1']);
  await softDeleteNote(w, 'a1');
  await softDeleteNote(w, 'a2');
  await wake(w, alice);
  expect(ranks()).toEqual(['b:1:1', 'c:1:1']);
  expect(valueOf(board.state()).total).toBe(2);
  board.stop();
});

test('empty to non-empty to empty is a persisted complete result each time', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  const board = alice.observe(authorLeaderboard, { top: 5 });
  await alice.settle();
  expect(valueOf(board.state())).toEqual({ entries: [], total: 0, me: null });
  await insertNote(w, 'n1', 'alice');
  await wake(w, alice);
  expect(valueOf(board.state()).me).toEqual({ rank: 1, id: 'alice', score: 1 });
  await softDeleteNote(w, 'n1');
  await wake(w, alice);
  expect(valueOf(board.state())).toEqual({ entries: [], total: 0, me: null });
  board.stop();
});

test('a source row image applied on the fast path still refreshes the dependent projection', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  const bob = await w.openClient({ actorId: 'bob' });
  const total = alice.observe(notesTotal, {});
  const entity = alice.engine.watch(
    sql<{ id: string }>`SELECT id FROM notes WHERE deleted_at IS NULL`
  );
  const stopEntity = entity.subscribe(() => undefined);
  await alice.settle();
  expect(valueOf(total.state())).toBe(0);
  const before = alice.link.queryLog().length;
  w.push.clearLog();
  await bob.mutate(setNote, { id: 'n1', body: 'hello', folderId: null });
  await bob.settle();
  await w.push.deliver();
  await alice.settle();
  expect(valueOf(total.state())).toBe(1);
  expect(
    alice.link
      .queryLog()
      .slice(before)
      .some((request) => request.startsWith('notesTotal'))
  ).toBe(true);
  stopEntity();
  total.stop();
});

test('a period result is not shown under the next period and refetches at the boundary without a domain write', async () => {
  const w = await open(Date.UTC(2026, 0, 1, 23, 59, 0));
  const alice = await w.openClient({ actorId: 'alice' });
  await insertNote(w, 'n1', 'bob', { createdAt: '2026-01-01T23:00:00.000Z' });
  const today = alice.observe(notesToday, {});
  await alice.settle();
  expect(valueOf(today.state())).toBe(1);
  alice.link.hold();
  w.time.clock.advance(61_000);
  await alice.settle();
  expect(today.state().availability).not.toBe('available');
  alice.link.online();
  await alice.link.release();
  w.time.clock.advance(1);
  await alice.settle();
  expect(valueOf(today.state())).toBe(0);
  today.stop();
});

test('freshness expiry revalidates without discarding the value, and offline keeps the stale value visible', async () => {
  const w = await open();
  const alice = await w.openClient({ actorId: 'alice' });
  const today = alice.observe(notesToday, {});
  await alice.settle();
  const requests = alice.link.queryLog().length;
  alice.link.offline();
  w.time.clock.advance(61_000);
  await alice.settle();
  w.time.clock.advance(2_000);
  await alice.settle();
  const state = today.state();
  if (state.availability !== 'available') throw new Error('expected available');
  expect(state.freshness.status).toBe('stale');
  expect(state.sync.kind).toBe('offline');
  expect(alice.link.queryLog().length).toBeGreaterThan(requests);
  alice.link.online();
  w.time.clock.advance(61_000);
  await alice.settle();
  const healed = today.state();
  if (healed.availability !== 'available')
    throw new Error('expected available');
  expect(healed.freshness.status).toBe('fresh');
  today.stop();
});
