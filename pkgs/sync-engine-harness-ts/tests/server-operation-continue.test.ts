import { afterEach, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { scanFile } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';

let ops: OperationWorld | undefined;

afterEach(async () => {
  await ops?.dispose();
  ops = undefined;
});

const SECOND = 1000;
const LINE = 'row,0123456789\n';
const LINES = 400;
const SLICE = LINE.length * 10;
const SLICES = LINES / 10;

async function open(): Promise<OperationWorld> {
  ops = await openOperationWorld();
  return ops;
}

function outcomeOf(client: WorldClient) {
  const watch = client.engine.openOperation(scanFile);
  watch.subscribe(() => undefined);
  return () => watch.getSnapshot();
}

async function submit(client: WorldClient, sliceBytes = SLICE) {
  const file = await client.engine.blobs.put(
    new TextEncoder().encode(LINE.repeat(LINES)),
    { contentType: 'text/csv' }
  );
  const result = await client.mutate(scanFile, { file, sliceBytes });
  expect(result.ok).toBe(true);
  await client.settle();
  return file;
}

async function attemptsOf(w: OperationWorld): Promise<number> {
  const rows = await w.world.server.db.query(
    sql<{
      attempts: number | string;
    }>`SELECT attempts FROM sync_engine_operations`
  );
  return Number(rows[0]?.attempts ?? -1);
}

test('an operation that deliberately continues is picked up again at once and is never counted as an unknown outcome', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.policy.slicesPerAttempt = 3;
  await submit(alice);
  await w.run();
  expect(outcome()).toMatchObject({ phase: 'retrying', reason: 'continuing' });
  expect(w.policy.sliceRuns).toEqual([0, 1, 2]);
  expect(await attemptsOf(w)).toBe(0);
  const rounds = await w.runAll(60);
  expect(rounds).toBeGreaterThan(6);
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { bytes: LINE.length * LINES, lines: LINES },
  });
  expect(w.policy.sliceRuns).toEqual(
    Array.from({ length: SLICES }, (_, index) => index)
  );
});

test('a crash between slices resumes at the checkpoint and never repeats a finished slice', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.policy.crashAtSlice = 5;
  await submit(alice);
  await w.run();
  expect(outcome()).toMatchObject({ phase: 'retrying', reason: 'reconciling' });
  expect(w.policy.sliceRuns).toEqual([0, 1, 2, 3, 4, 5]);
  w.world.time.clock.advance(2 * SECOND);
  await w.runAll(5);
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.policy.sliceRuns).toEqual([
    0,
    1,
    2,
    3,
    4,
    5,
    ...Array.from({ length: SLICES - 5 }, (_, index) => index + 5),
  ]);
});

test('continuing attempts and a later crash together still resolve inside the unknown outcome budget', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.policy.slicesPerAttempt = 2;
  w.policy.crashAtSlice = 31;
  await submit(alice);
  for (let round = 0; round < 40; round += 1) {
    w.world.time.clock.advance(2 * SECOND);
    await w.run();
  }
  expect(outcome()?.phase).toBe('succeeded');
});

test('a read outside the file or beyond the range bound is refused as a rejection', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.policy.overreadBytes = 1;
  await submit(alice);
  await w.run();
  expect(outcome()).toMatchObject({ phase: 'rejected', code: 'blob_range' });
});

test('ranged reads return exact bytes across chunk boundaries', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  const lines = 40_000;
  const file = await alice.engine.blobs.put(
    new TextEncoder().encode(LINE.repeat(lines)),
    { contentType: 'text/csv' }
  );
  await alice.mutate(scanFile, { file, sliceBytes: 100_003 });
  await alice.settle();
  await w.runAll(5);
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { bytes: LINE.length * lines, lines },
  });
  expect(w.policy.sliceRuns.length).toBe(
    Math.ceil((LINE.length * lines) / 100_003)
  );
});
