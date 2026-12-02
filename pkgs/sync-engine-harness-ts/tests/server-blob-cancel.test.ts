import { afterEach, expect, test } from 'bun:test';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { importFile } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';
import { BLOB_CHUNK_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';

let ops: OperationWorld | undefined;

afterEach(async () => {
  await ops?.dispose();
  ops = undefined;
});

const SECOND = 1000;
const SIZE = 2 * BLOB_CHUNK_BYTES + 1000;

function fileBytes(): Uint8Array {
  const bytes = new Uint8Array(SIZE);
  for (let index = 0; index < SIZE; index += 1)
    bytes[index] = (index * 13 + 5) % 251;
  return bytes;
}

async function open(): Promise<OperationWorld> {
  ops = await openOperationWorld();
  return ops;
}

function outcomeOf(client: WorldClient) {
  const watch = client.engine.openOperation(importFile);
  watch.subscribe(() => undefined);
  return () => watch.getSnapshot();
}

async function submit(client: WorldClient) {
  const file = await client.engine.blobs.put(fileBytes(), {
    contentType: 'text/csv',
  });
  const result = await client.mutate(importFile, { label: 'file', file });
  if (!result.ok) throw new Error('the request was refused');
  return result.mutationId;
}

async function staged(client: WorldClient) {
  const [row] = await client.db.query(sql<{
    blobs: number;
    chunks: number;
    links: number;
  }>`
    SELECT
      (SELECT COUNT(*) FROM sync_engine_staged_blobs) AS blobs,
      (SELECT COUNT(*) FROM sync_engine_staged_blob_chunks) AS chunks,
      (SELECT COUNT(*) FROM sync_engine_staged_mutation_blobs) AS links
  `);
  return {
    blobs: Number(row?.blobs),
    chunks: Number(row?.chunks),
    links: Number(row?.links),
  };
}

async function elapse(w: OperationWorld, client: WorldClient, ms: number) {
  w.world.time.clock.advance(ms);
  await client.settle();
}

test('cancelling a request the server has not accepted discards it and its staged file', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  alice.link.offline();
  const mutationId = await submit(alice);
  await alice.settle();
  expect(await alice.engine.cancelUnacceptedMutation(mutationId)).toBe(
    'cancelled'
  );
  expect(await alice.engine.pendingMutationCount()).toBe(0);
  expect(await staged(alice)).toEqual({ blobs: 0, chunks: 0, links: 0 });
  alice.link.online();
  await elapse(w, alice, 2 * 60 * SECOND);
  await w.runAll();
  expect(w.blobStore.putCount()).toBe(0);
  expect(w.policy.imported).toEqual([]);
});

test('a cancelled request is never sent when the device comes back online', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.offline();
  const mutationId = await submit(alice);
  await alice.settle();
  await alice.engine.cancelUnacceptedMutation(mutationId);
  await submit(alice);
  alice.link.online();
  await elapse(w, alice, 2 * 60 * SECOND);
  await w.runAll();
  expect(w.policy.imported).toHaveLength(1);
  expect(outcome()?.phase).toBe('succeeded');
});

test('a request the server already accepted cannot be cancelled and still completes', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  const mutationId = await submit(alice);
  await alice.settle();
  expect(outcome()?.phase).toBe('accepted');
  expect(await alice.engine.cancelUnacceptedMutation(mutationId)).toBe(
    'not_cancellable'
  );
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.policy.imported).toHaveLength(1);
});

test('cancelling a request that is not queued answers that it is not cancellable', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  expect(await alice.engine.cancelUnacceptedMutation('unknown')).toBe(
    'not_cancellable'
  );
  alice.link.offline();
  const mutationId = await submit(alice);
  await alice.settle();
  expect(await alice.engine.cancelUnacceptedMutation(mutationId)).toBe(
    'cancelled'
  );
  expect(await alice.engine.cancelUnacceptedMutation(mutationId)).toBe(
    'not_cancellable'
  );
});

test('a failed attempt to send the file is reported on the outcome until a chunk gets through', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.blobStore.failNextPuts(1);
  await submit(alice);
  await alice.settle();
  expect(outcome()).toMatchObject({
    phase: 'queued',
    upload: { totalBytes: SIZE, interrupted: true },
  });
  await elapse(w, alice, 10 * SECOND);
  expect(outcome()?.phase).toBe('accepted');
});

test('stopping the engine does not wait for a file request that never answers', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  alice.link.hold();
  await submit(alice);
  await alice.settle();
  expect(alice.link.heldCount()).toBeGreaterThan(0);
  await alice.suspend();
  expect(w.policy.imported).toEqual([]);
});
