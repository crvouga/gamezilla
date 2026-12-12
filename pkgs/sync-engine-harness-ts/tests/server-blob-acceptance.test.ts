import { afterEach, expect, test } from 'bun:test';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import {
  sha256BytesHex,
  treeDigestOfBytes,
} from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  BlobChunkUpload,
  BlobTransport,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import {
  BLOB_CHUNK_BYTES,
  MAX_ACTOR_BLOBS,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { storeBlobChunk } from '@pkgs/sync-engine-server-ts/blob-upload';
import { BlobRefusedError } from '@pkgs/sync-engine-shared-ts/failures';
import { createWorldTracker } from './operation-world-fixture';

const worlds = createWorldTracker();

afterEach(worlds.disposeAll);

const HOUR = 60 * 60 * 1000;

async function open() {
  const ops = await worlds.open();
  await ops.world.openClient({ actorId: 'alice' });
  await ops.world.openClient({ actorId: 'bob' });
  return ops;
}

type Upload = {
  readonly id: string;
  readonly size?: number;
  readonly contentType?: string;
  readonly finish?: boolean;
  readonly declaredSha256?: string;
};

async function upload(
  transport: BlobTransport,
  options: Upload,
  bytes: Uint8Array = new Uint8Array(1000).fill(7)
): Promise<BlobRef> {
  const ref: BlobRef = {
    id: options.id,
    size: options.size ?? bytes.byteLength,
    contentType: options.contentType ?? 'text/csv',
    sha256: options.declaredSha256 ?? treeDigestOfBytes(bytes),
  };
  const chunkCount = Math.ceil(bytes.byteLength / BLOB_CHUNK_BYTES);
  for (let index = 0; index < chunkCount; index += 1) {
    const chunk = bytes.slice(
      index * BLOB_CHUNK_BYTES,
      (index + 1) * BLOB_CHUNK_BYTES
    );
    await transport.putChunk({
      id: ref.id,
      index,
      bytes: chunk,
      sha256: sha256BytesHex(chunk),
      declaration: {
        size: ref.size,
        contentType: ref.contentType,
        sha256: ref.sha256,
      },
    });
  }
  if (options.finish !== false) await transport.complete(ref.id);
  return ref;
}

function createSubmitter() {
  let sequence = 0;
  return async (
    w: OperationWorld,
    device: string,
    file: BlobRef
  ): Promise<{ readonly status: string; readonly code?: string }> => {
    sequence += 1;
    const id = `00000000-0000-7000-8000-${String(sequence).padStart(12, '0')}`;
    const result = await w.world.server.handlers.handleMutations([
      {
        id,
        name: 'importFile',
        args: JSON.stringify({ label: 'forged', file }),
        clientId: device,
        seq: sequence,
        createdAt: new Date(w.world.time.clock.now()).toISOString(),
        originTraceparent: null,
      },
    ]);
    const verdict = result.verdicts[0];
    return verdict?.status === 'rejected'
      ? { status: 'rejected', code: verdict.code }
      : { status: verdict?.status ?? 'none' };
  };
}

const submit = createSubmitter();

async function refusal(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (error) {
    if (error instanceof BlobRefusedError) return error.code;
    throw error;
  }
  return 'accepted';
}

test('a finished file of the same actor is accepted and bound to the operation', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const file = await upload(alice, { id: 'mine' });
  expect(await submit(w, 'device-alice', file)).toEqual({ status: 'applied' });
});

test('another actor can neither reference, extend nor see a file', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const bob = w.world.server.blobTransport('device-bob');
  const file = await upload(alice, { id: 'alices' });
  expect(await submit(w, 'device-bob', file)).toEqual({
    status: 'rejected',
    code: 'blob_missing',
  });
  expect(await bob.status('alices')).toEqual({
    state: 'unknown',
    received: [],
  });
  expect(await refusal(upload(bob, { id: 'alices' }))).toBe('blob_missing');
  expect(await refusal(bob.complete('alices'))).toBe('blob_missing');
});

function chunkUpload(id: string, bytes: Uint8Array): BlobChunkUpload {
  return {
    id,
    index: 0,
    bytes,
    sha256: sha256BytesHex(bytes),
    declaration: {
      size: bytes.byteLength,
      contentType: 'text/csv',
      sha256: treeDigestOfBytes(bytes),
    },
  };
}

// The first blob-row lookup misses, so the insert takes the ON CONFLICT path
// against a row that already belongs to someone else.
function hideFirstBlobLookup(db: SqlClient): {
  readonly client: SqlClient;
  readonly hidLookup: () => boolean;
} {
  let hidden = false;
  const wrap = (inner: SqlClient): SqlClient => ({
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    prepare: (query) => inner.prepare(query),
    query: <T extends Record<string, unknown>>(query: Sql<T>) => {
      if (
        !hidden &&
        query.sql.includes('FROM sync_engine_blobs WHERE blob_id')
      ) {
        hidden = true;
        return Promise.resolve([]);
      }
      return inner.query(query);
    },
    run: (query) => inner.run(query),
    transaction: (body, mode) =>
      inner.transaction((tx) => body(wrap(tx)), mode),
  });
  return { client: wrap(db), hidLookup: () => hidden };
}

test('a chunk for a blob owned by another actor is refused before putChunk', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const bytes = new Uint8Array(1000).fill(7);
  await upload(alice, { id: 'alices', finish: false }, bytes);
  const chunk = chunkUpload('alices', bytes);
  const puts = w.blobStore.putCount();
  const deps = {
    store: w.blobStore,
    now: () => w.world.time.clock.now(),
    createId: () => 'bob-did-not-insert',
  };
  expect(
    await refusal(
      storeBlobChunk({ ...deps, db: w.world.server.db }, 'bob', chunk)
    )
  ).toBe('blob_missing');
  expect(w.blobStore.putCount()).toBe(puts);
  const missed = hideFirstBlobLookup(w.world.server.db);
  expect(
    await refusal(
      storeBlobChunk({ ...deps, db: missed.client }, 'bob', chunk)
    )
  ).toBe('blob_missing');
  expect(missed.hidLookup()).toBe(true);
  expect(w.blobStore.putCount()).toBe(puts);
  expect(await w.blobStore.chunkCount('alices')).toBe(1);
});

test('a file that expired before the request arrived is refused as missing', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const file = await upload(alice, { id: 'stale' });
  w.world.time.clock.advance(25 * HOUR);
  expect(await submit(w, 'device-alice', file)).toEqual({
    status: 'rejected',
    code: 'blob_missing',
  });
  expect(await w.pruneBlobs()).toBe(1);
});

test('a file that was never finished cannot be referenced', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const file = await upload(alice, { id: 'partial', finish: false });
  expect(await submit(w, 'device-alice', file)).toEqual({
    status: 'rejected',
    code: 'blob_missing',
  });
});

test('a reference whose size or hash differs from the stored file is refused', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const file = await upload(alice, { id: 'exact' });
  for (const forged of [
    { ...file, size: file.size + 1 },
    { ...file, sha256: 'b'.repeat(64) },
  ])
    expect(await submit(w, 'device-alice', forged)).toEqual({
      status: 'rejected',
      code: 'blob_missing',
    });
});

test('a stored file over the contract bound or of another type is refused with its own code', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const large = await upload(alice, { id: 'large' }, new Uint8Array(2_000_001));
  expect(await submit(w, 'device-alice', large)).toEqual({
    status: 'rejected',
    code: 'blob_too_large',
  });
  const image = await upload(alice, { id: 'image', contentType: 'image/png' });
  expect(await submit(w, 'device-alice', image)).toEqual({
    status: 'rejected',
    code: 'blob_type',
  });
});

test('an actor cannot hold more files than the bound', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  for (let index = 0; index < MAX_ACTOR_BLOBS; index += 1)
    await upload(alice, { id: `blob-${String(index)}`, finish: false });
  expect(await refusal(upload(alice, { id: 'one-too-many' }))).toBe(
    'blob_quota'
  );
});

test('a chunk that contradicts the declaration or its own hash is refused', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  await upload(alice, { id: 'declared', finish: false });
  const declaration = {
    size: 999,
    contentType: 'text/csv',
    sha256: treeDigestOfBytes(new Uint8Array(999)),
  };
  const bytes = new Uint8Array(999);
  expect(
    await refusal(
      alice.putChunk({
        id: 'declared',
        index: 0,
        bytes,
        sha256: sha256BytesHex(bytes),
        declaration,
      })
    )
  ).toBe('blob_conflict');
  expect(
    await refusal(
      alice.putChunk({
        id: 'fresh',
        index: 0,
        bytes,
        sha256: 'c'.repeat(64),
        declaration,
      })
    )
  ).toBe('blob_corrupt');
  expect(
    await refusal(
      alice.putChunk({
        id: 'wrong-length',
        index: 3,
        bytes,
        sha256: sha256BytesHex(bytes),
        declaration,
      })
    )
  ).toBe('blob_conflict');
});

test('a file that was never referenced expires and is deleted by the pruning round', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  await upload(alice, { id: 'orphan' });
  expect(await w.blobStore.blobIds()).toEqual(['orphan']);
  expect(await w.pruneBlobs()).toBe(0);
  w.world.time.clock.advance(25 * HOUR);
  expect(await w.pruneBlobs()).toBe(1);
  expect(await w.blobStore.blobIds()).toEqual([]);
});

test('a file whose declared digest does not match its chunks is refused at completion and removed', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  expect(
    await refusal(
      upload(alice, { id: 'forged', declaredSha256: 'd'.repeat(64) })
    )
  ).toBe('blob_corrupt');
  expect(await w.blobStore.blobIds()).toEqual([]);
  expect(await alice.status('forged')).toEqual({
    state: 'unknown',
    received: [],
  });
});

test('completing a file with chunks still missing answers incomplete and keeps what arrived', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const bytes = new Uint8Array(BLOB_CHUNK_BYTES + 10).fill(5);
  const ref: BlobRef = {
    id: 'two',
    size: bytes.byteLength,
    contentType: 'text/csv',
    sha256: treeDigestOfBytes(bytes),
  };
  const first = bytes.slice(0, BLOB_CHUNK_BYTES);
  await alice.putChunk({
    id: 'two',
    index: 0,
    bytes: first,
    sha256: sha256BytesHex(first),
    declaration: {
      size: ref.size,
      contentType: ref.contentType,
      sha256: ref.sha256,
    },
  });
  expect(await refusal(alice.complete('two'))).toBe('blob_incomplete');
  expect((await alice.status('two')).received).toEqual([0]);
});

test('a file spanning several chunks completes from the recorded chunk digests', async () => {
  const w = await open();
  const alice = w.world.server.blobTransport('device-alice');
  const bytes = new Uint8Array(3 * BLOB_CHUNK_BYTES + 17).map(
    (_, index) => (index * 7) % 251
  );
  const file = await upload(alice, { id: 'wide' }, bytes);
  expect(await submit(w, 'device-alice', file)).toEqual({ status: 'applied' });
  expect(w.blobStore.storeReads()).toBe(0);
});
