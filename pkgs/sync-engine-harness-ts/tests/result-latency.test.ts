import { afterEach, expect, test } from 'bun:test';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { notesTotal } from '@pkgs/sync-engine-harness-ts/result-queries';
import type { ResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';
import { openResultWorld } from '@pkgs/sync-engine-harness-ts/result-world';

const LOCAL_READ_TURN_BOUND = 40;
const LIVE_UPDATE_TURN_BOUND = 200;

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

async function turnsUntil(done: () => boolean, bound: number): Promise<number> {
  for (let turns = 0; turns <= bound; turns += 1) {
    if (done()) return turns;
    await Promise.resolve();
  }
  throw new Error(`not reached within ${String(bound)} microtask turns`);
}

async function insertNote(w: ResultWorld, id: string): Promise<void> {
  const at = new Date(w.time.clock.now()).toISOString();
  await w.serverRun(
    sql`INSERT INTO notes (id, folder_id, title, body, owner_id, created_at, updated_at)
        VALUES (${id}, ${null}, ${id}, ${'body'}, ${'bob'}, ${at}, ${at})`
  );
}

test('a persisted result is read from local SQLite with no clock advance and no network answer', async () => {
  const world = await openWorld();
  await insertNote(world, 'n1');
  const db = SqlClientImplBunSqlite.openMemory();
  const first = await world.openClient({ actorId: 'alice', db });
  const warm = first.observe(notesTotal, {});
  await first.settle();
  expect(warm.state()).toMatchObject({ availability: 'available', value: 1 });
  warm.stop();
  await first.suspend();

  const startedAt = world.time.clock.now();
  const restarted = await world.openClient({
    actorId: 'alice',
    db,
    startOffline: true,
  });
  const watch = restarted.observe(notesTotal, {});
  const turns = await turnsUntil(
    () => watch.state().availability === 'available',
    LOCAL_READ_TURN_BOUND
  );
  expect(world.time.clock.now() - startedAt).toBe(0);
  expect(watch.state()).toMatchObject({ availability: 'available', value: 1 });
  expect(turns).toBeLessThanOrEqual(LOCAL_READ_TURN_BOUND);
  watch.stop();
  await restarted.close();
});

test('a push reaches the displayed value within a bounded number of turns and no virtual time', async () => {
  const world = await openWorld();
  const client = await world.openClient({ actorId: 'alice' });
  const watch = client.observe(notesTotal, {});
  await client.settle();
  expect(watch.state()).toMatchObject({ availability: 'available', value: 0 });

  await insertNote(world, 'n1');
  await world.serverNotify(['user:notes-all'], ['notes']);
  const startedAt = world.time.clock.now();
  const delivered = world.push.deliver();
  const turns = await turnsUntil(() => {
    const state = watch.state();
    return state.availability === 'available' && state.value === 1;
  }, LIVE_UPDATE_TURN_BOUND);
  await delivered;
  expect(world.time.clock.now() - startedAt).toBe(0);
  expect(turns).toBeLessThanOrEqual(LIVE_UPDATE_TURN_BOUND);
  watch.stop();
});
