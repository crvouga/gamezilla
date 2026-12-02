import { afterEach, expect, test } from 'bun:test';
import { importFile } from '@pkgs/sync-engine-harness-ts/operation-contracts';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import { openOperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';
import {
  sha256BytesHex,
  treeDigestOfBytes,
} from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import { BLOB_CHUNK_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';

let ops: OperationWorld | undefined;

afterEach(async () => {
  await ops?.dispose();
  ops = undefined;
});

const SECOND = 1000;

export function fileBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index += 1)
    bytes[index] = (index * 31 + 7) % 251;
  return bytes;
}

const THREE_CHUNKS = 2 * BLOB_CHUNK_BYTES + 1000;

function outcomeOf(client: WorldClient) {
  const watch = client.engine.openOperation(importFile);
  watch.subscribe(() => undefined);
  return () => watch.getSnapshot();
}

async function stage(client: WorldClient, bytes: Uint8Array) {
  return client.engine.blobs.put(bytes, { contentType: 'text/csv' });
}

test('a file is staged locally, uploaded in chunks, and read by the executor from the server store', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  const bytes = fileBytes(THREE_CHUNKS);
  const file = await stage(alice, bytes);
  expect(file).toEqual({
    id: file.id,
    size: THREE_CHUNKS,
    contentType: 'text/csv',
    sha256: treeDigestOfBytes(bytes),
  });
  const submitted = await alice.mutate(importFile, { label: 'one', file });
  expect(submitted.ok).toBe(true);
  await alice.settle();
  expect(outcome()?.phase).toBe('accepted');
  expect(await ops.blobStore.chunkCount(file.id)).toBe(3);
  await ops.run();
  expect(outcome()).toEqual({
    phase: 'succeeded',
    result: { bytes: THREE_CHUNKS, sha256: sha256BytesHex(bytes) },
  });
  expect(ops.policy.imported).toEqual([{ label: 'one', bytes: THREE_CHUNKS }]);
});

test('while requests fail the outcome stays queued with no bytes sent and reports the interruption, then progress reaches the total', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const outcome = outcomeOf(alice);
  alice.link.offline();
  const file = await stage(alice, fileBytes(THREE_CHUNKS));
  await alice.mutate(importFile, { label: 'later', file });
  await alice.settle();
  expect(outcome()).toEqual({
    phase: 'queued',
    upload: { sentBytes: 0, totalBytes: THREE_CHUNKS, interrupted: true },
  });
  alice.link.online();
  ops.world.time.clock.advance(60 * SECOND);
  await alice.settle();
  expect(outcome()?.phase).toBe('accepted');
  await ops.run();
  expect(outcome()?.phase).toBe('succeeded');
});

test('a file that exceeds the declared bound is refused before anything is queued', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const file = await stage(alice, fileBytes(2_000_001));
  const result = await alice.mutate(importFile, { label: 'big', file });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.failures[0]?.code).toBe('blob_too_large');
  expect(await alice.engine.pendingMutationCount()).toBe(0);
});

test('a content type outside the declared list is refused', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const file = await alice.engine.blobs.put(fileBytes(10), {
    contentType: 'image/png',
  });
  const result = await alice.mutate(importFile, { label: 'png', file });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.failures[0]?.code).toBe('blob_type');
});

test('a reference to a file this device never staged is refused', async () => {
  ops = await openOperationWorld();
  const alice = await ops.world.openClient({ actorId: 'alice' });
  const result = await alice.mutate(importFile, {
    label: 'ghost',
    file: {
      id: 'ghost-blob',
      size: 10,
      contentType: 'text/csv',
      sha256: 'a'.repeat(64),
    },
  });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.failures[0]?.code).toBe('blob_missing');
});
