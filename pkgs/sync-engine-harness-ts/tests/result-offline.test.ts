import { afterEach, expect, test } from 'bun:test';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  serverRejectNote,
  setNote,
} from '@pkgs/sync-engine-harness-ts/mutations';
import { exampleQueryRegistry } from '@pkgs/sync-engine-harness-ts/registries';
import {
  authorLeaderboard,
  notesTotal,
} from '@pkgs/sync-engine-harness-ts/result-queries';
import type { ResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import { prewarmSpecs } from '@pkgs/sync-engine-results-shared-ts/session-queries';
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

test('a prewarmed essential result is readable offline after a restart before any screen asked for it', async () => {
  const world = await openWorld();
  const w = world;
  const db = SqlClientImplBunSqlite.openMemory();
  const sessionQueries = prewarmSpecs(exampleQueryRegistry, {
    actorId: 'alice',
  });
  expect(sessionQueries.map((spec) => spec.name)).toEqual(['notesTotal']);
  const first = await w.openClient({ actorId: 'alice', db, sessionQueries });
  await first.settle();
  await first.suspend();
  const second = await w.openClient({
    actorId: 'alice',
    db,
    sessionQueries,
    startOffline: true,
  });
  const total = second.observe(notesTotal, {});
  await second.settle();
  expect(valueOf(total.state())).toBe(0);
  total.stop();
});

test('a held essential scope is never evicted while an opportunistic one is', async () => {
  const world = await openWorld();
  const w = world;
  const db = SqlClientImplBunSqlite.openMemory();
  const sessionQueries = prewarmSpecs(exampleQueryRegistry, {
    actorId: 'alice',
  });
  const alice = await w.openClient({
    actorId: 'alice',
    db,
    sessionQueries,
    retention: { maxScopes: 1, maxBytes: 1024 * 1024 },
  });
  const board = alice.observe(authorLeaderboard, { top: 2 });
  await alice.settle();
  board.stop();
  const kept = await db.query(sql<{ query_name: string }>`
    SELECT query_name FROM sync_engine_query_snapshots WHERE kind = 'result' ORDER BY query_name
  `);
  expect(kept.map((row) => row.query_name)).toEqual([
    'authorLeaderboard',
    'notesTotal',
  ]);
  const next = alice.observe(authorLeaderboard, { top: 3 });
  await alice.settle();
  next.stop();
  const after = await db.query(sql<{ query_name: string }>`
    SELECT query_name FROM sync_engine_query_snapshots WHERE kind = 'result' ORDER BY query_name
  `);
  expect(after.map((row) => row.query_name)).toEqual([
    'authorLeaderboard',
    'notesTotal',
  ]);
});

test('a rejected offline write leaves the authoritative result untouched and clears the pending count', async () => {
  const world = await openWorld();
  const w = world;
  const alice = await w.openClient({ actorId: 'alice' });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  alice.link.offline();
  await alice.mutate(serverRejectNote, { id: 'n1', body: 'refused' });
  await alice.settle();
  const waiting = total.state();
  if (waiting.availability !== 'available')
    throw new Error('expected available');
  expect(waiting.pendingWrites).toBe(1);
  alice.link.online();
  alice.engine.wakeUploads();
  await alice.settle();
  await alice.engine.refreshQueries();
  await alice.settle();
  const settled = total.state();
  if (settled.availability !== 'available')
    throw new Error('expected available');
  expect(settled.value).toBe(0);
  expect(settled.pendingWrites).toBe(0);
  total.stop();
});

test('a duplicated delivery of the same queued write counts once', async () => {
  const world = await openWorld();
  const w = world;
  const alice = await w.openClient({ actorId: 'alice' });
  const total = alice.observe(notesTotal, {});
  await alice.settle();
  alice.link.offline();
  await alice.mutate(setNote, { id: 'n1', body: 'once', folderId: null });
  await alice.settle();
  const queued = await alice.db.query(
    sql<{
      id: string;
      name: string;
      args: string;
      client_id: string;
      seq: number;
      created_at: string;
    }>`SELECT id, name, args, client_id, seq, created_at FROM sync_engine_mutations WHERE deleted_at IS NULL`
  );
  const rows = queued.map((row) => ({
    id: row.id,
    name: row.name,
    args: row.args,
    clientId: row.client_id,
    seq: row.seq,
    createdAt: row.created_at,
    originTraceparent: null,
  }));
  await w.server.handlers.handleMutations(rows);
  await w.server.handlers.handleMutations(rows);
  alice.link.online();
  await alice.engine.refreshQueries();
  await alice.settle();
  expect(valueOf(total.state())).toBe(1);
  total.stop();
});
