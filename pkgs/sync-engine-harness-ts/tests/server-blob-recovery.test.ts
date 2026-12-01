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
const HOUR = 60 * 60 * SECOND;
const SIZE = 2 * BLOB_CHUNK_BYTES + 1000;

function fileBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index += 1)
    bytes[index] = (index * 17 + 3) % 253;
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

async function submit(client: WorldClient, label = 'file') {
  const file = await client.engine.blobs.put(fileBytes(SIZE), {
    contentType: 'text/csv',
  });
  const result = await client.mutate(importFile, { label, file });
  expect(result.ok).toBe(true);
  return file;
}

async function stagedCount(client: WorldClient): Promise<number> {
  const rows = await client.db.query(
    sql<{ n: number }>`SELECT COUNT(*) AS n FROM sync_engine_staged_blobs`
  );
  return Number(rows[0]?.n ?? 0);
}

async function elapse(w: OperationWorld, client: WorldClient, ms: number) {
  w.world.time.clock.advance(ms);
  await client.settle();
}

test('an upload interrupted part way resumes after a reload and sends only the missing chunks', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  w.blobStore.failNextPuts(2);
  const file = await submit(alice);
  await alice.settle();
  expect(w.blobStore.putCount()).toBe(1);
  await alice.suspend();
  const reopened = await w.world.openClient({ actorId: 'alice', db: alice.db });
  const outcome = outcomeOf(reopened);
  await elapse(w, reopened, 10 * SECOND);
  expect(w.blobStore.putCount()).toBe(3);
  expect(await w.blobStore.chunkCount(file.id)).toBe(3);
  expect(outcome()?.phase).toBe('accepted');
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
});

test('a chunk delivered twice is stored once', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  alice.link.duplicateNextChunks(1);
  await submit(alice);
  await alice.settle();
  expect(w.blobStore.putCount()).toBe(3);
  expect(
    alice.link.blobLog().filter((line) => line.endsWith(':again'))
  ).toHaveLength(1);
});

test('a response lost after the chunk was stored is recovered without storing it again', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.loseNextChunkResponses(1);
  await submit(alice);
  await alice.settle();
  await elapse(w, alice, 10 * SECOND);
  expect(w.blobStore.putCount()).toBe(3);
  expect(outcome()?.phase).toBe('accepted');
});

test('a file used by two requests is sent once and both requests read it', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const file = await alice.engine.blobs.put(fileBytes(SIZE), {
    contentType: 'text/csv',
  });
  await alice.mutate(importFile, { label: 'a', file });
  await alice.mutate(importFile, { label: 'b', file });
  await alice.settle();
  expect(w.blobStore.putCount()).toBe(3);
  await w.runAll();
  expect(w.policy.imported.map((entry) => entry.label).sort()).toEqual([
    'a',
    'b',
  ]);
});

test('a chunk damaged in transit is refused at the chunk upload and nothing is kept', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.corruptNextChunks(1);
  await submit(alice);
  await alice.settle();
  expect(outcome()).toEqual({
    phase: 'rejected',
    code: 'blob_corrupt',
    message: 'The file was damaged while it was sent. Choose it again.',
  });
  expect(await stagedCount(alice)).toBe(0);
  expect(w.policy.imported).toHaveLength(0);
  w.world.time.clock.advance(25 * HOUR);
  expect(await w.pruneBlobs()).toBe(1);
  expect(await w.blobStore.blobIds()).toEqual([]);
});

test('bytes damaged on the device before sending are refused when the upload is completed and nothing is kept', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.offline();
  const file = await submit(alice);
  await alice.settle();
  await alice.db.run(
    sql`UPDATE sync_engine_staged_blob_chunks SET data = ${'AAAA'} || substr(data, 5) WHERE chunk_index = ${0}`
  );
  alice.link.online();
  await elapse(w, alice, 2 * 60 * SECOND);
  expect(outcome()).toEqual({
    phase: 'rejected',
    code: 'blob_corrupt',
    message: 'The file was damaged while it was sent. Choose it again.',
  });
  expect(await w.blobStore.chunkCount(file.id)).toBe(0);
  expect(await stagedCount(alice)).toBe(0);
  expect(w.policy.imported).toHaveLength(0);
});

test('completing an upload never reads the stored bytes back', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  await submit(alice);
  await alice.settle();
  expect(outcome()?.phase).toBe('accepted');
  expect(w.blobStore.storeReads()).toBe(0);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.blobStore.storeReads()).toBeGreaterThan(0);
});

test('a partly uploaded file that expired on the server is sent again in full', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  w.blobStore.failNextPuts(2);
  const file = await submit(alice);
  await alice.settle();
  alice.link.offline();
  await elapse(w, alice, 25 * HOUR);
  expect(await w.pruneBlobs()).toBe(1);
  expect(await w.blobStore.chunkCount(file.id)).toBe(0);
  alice.link.online();
  await elapse(w, alice, 2 * 60 * SECOND);
  expect(w.blobStore.putCount()).toBe(4);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
});

test('a settled operation keeps its file for the retention window and then the pruning round deletes it', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const file = await submit(alice);
  await alice.settle();
  await w.run();
  w.world.time.clock.advance(23 * HOUR);
  expect(await w.pruneBlobs()).toBe(0);
  expect(await w.blobStore.blobIds()).toEqual([file.id]);
  w.world.time.clock.advance(2 * HOUR);
  expect(await w.pruneBlobs()).toBe(1);
  expect(await w.blobStore.blobIds()).toEqual([]);
});

test('an executor failure leaves the file in place for the retry', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  const file = await submit(alice);
  await alice.settle();
  w.policy.failImports = 1;
  await w.run();
  expect(outcome()?.phase).toBe('retrying');
  expect(await w.blobStore.blobIds()).toEqual([file.id]);
  w.world.time.clock.advance(5 * SECOND);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(w.policy.imported).toEqual([{ label: 'file', bytes: SIZE }]);
});

test('clearing the cache keeps a queued file and its bytes and the upload still completes', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.offline();
  await submit(alice);
  await alice.settle();
  await alice.engine.clearLocalData({ reason: 'cache' });
  await alice.settle();
  expect(await stagedCount(alice)).toBe(1);
  alice.link.online();
  await elapse(w, alice, 2 * 60 * SECOND);
  await w.run();
  expect(outcome()?.phase).toBe('succeeded');
  expect(await stagedCount(alice)).toBe(0);
});

test('a staged file that no request ever used is dropped from the device after a day', async () => {
  const w = await open();
  const alice = await w.world.openClient({ actorId: 'alice' });
  await alice.engine.blobs.put(fileBytes(SIZE), { contentType: 'text/csv' });
  expect(await stagedCount(alice)).toBe(1);
  await alice.suspend();
  w.world.time.clock.advance(25 * HOUR);
  const reopened = await w.world.openClient({ actorId: 'alice', db: alice.db });
  await reopened.settle();
  expect(await stagedCount(reopened)).toBe(0);
  expect(w.blobStore.putCount()).toBe(0);
});
