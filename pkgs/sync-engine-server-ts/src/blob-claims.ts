import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import type {
  BlobRange,
  BlobReader,
  BlobRef,
  BlobStore,
} from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { MAX_BLOB_RANGE_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { BLOB_REFUSAL_MESSAGES } from '@pkgs/sync-engine-shared-ts/failures';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { type BlobRecord, isoOf, readBlobRecord } from './blob-records';

const missing = (): MutationError =>
  new MutationError('blob_missing', BLOB_REFUSAL_MESSAGES.blob_missing);

function matches(record: BlobRecord | undefined, ref: BlobRef): boolean {
  return (
    record !== undefined &&
    record.state === 'ready' &&
    Number(record.size) === ref.size &&
    record.sha256 === ref.sha256 &&
    record.content_type === ref.contentType
  );
}

async function referenced(
  db: Pick<SqlClient, 'query'>,
  blobId: string
): Promise<boolean> {
  const [row] = await db.query(sql<{ blob_id: string }>`
    SELECT blob_id FROM sync_engine_blob_refs WHERE blob_id = ${blobId} LIMIT 1
  `);
  return row !== undefined;
}

export async function claimBlobRefs(
  tx: Pick<SqlClient, 'query' | 'run'>,
  claim: {
    readonly actorId: string;
    readonly mutationId: string;
    readonly refs: readonly BlobRef[];
    readonly nowMs: number;
  }
): Promise<void> {
  const at = isoOf(claim.nowMs);
  for (const ref of claim.refs) {
    const record = await readBlobRecord(tx, ref.id);
    if (!matches(record, ref) || record?.actor_id !== claim.actorId)
      throw missing();
    const expired = Date.parse(record.expires_at) <= claim.nowMs;
    if (expired && !(await referenced(tx, ref.id))) throw missing();
  }
  const rows = claim.refs.map((ref) => [
    `${claim.mutationId}:${ref.id}`,
    ref.id,
    claim.mutationId,
    at,
    at,
    null,
  ]);
  await runSqlChunks(rows, 100, async (chunk) => {
    await tx.run(sql`
      INSERT INTO sync_engine_blob_refs (
        id, blob_id, mutation_id, created_at, updated_at, deleted_at
      ) VALUES ${bulk(chunk)}
      ON CONFLICT (blob_id, mutation_id) DO NOTHING
    `);
  });
}

export function unavailableBlobReader(): BlobReader {
  const refuse = (): Promise<never> => Promise.reject(missing());
  return { open: refuse, bytes: refuse };
}

async function concat(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let total = 0;
  for await (const part of stream) {
    parts.push(part);
    total += part.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function checkedRange(ref: BlobRef, range: BlobRange | undefined): BlobRange {
  if (range === undefined) return { offset: 0, length: ref.size };
  const valid =
    Number.isInteger(range.offset) &&
    Number.isInteger(range.length) &&
    range.offset >= 0 &&
    range.length >= 1 &&
    range.length <= MAX_BLOB_RANGE_BYTES &&
    range.offset + range.length <= ref.size;
  if (!valid)
    throw new MutationError(
      'blob_range',
      'The requested part of the file is outside it or too large to read at once.'
    );
  return range;
}

export function blobReaderFor(args: {
  readonly db: Pick<SqlClient, 'query'>;
  readonly store: BlobStore;
  readonly mutationId: string;
}): BlobReader {
  const open = async (
    ref: BlobRef,
    range?: BlobRange
  ): Promise<ReadableStream<Uint8Array>> => {
    const bounds = checkedRange(ref, range);
    const [link] = await args.db.query(sql<{ blob_id: string }>`
      SELECT blob_id FROM sync_engine_blob_refs
      WHERE blob_id = ${ref.id} AND mutation_id = ${args.mutationId}
    `);
    const record = await readBlobRecord(args.db, ref.id);
    if (link === undefined || !matches(record, ref)) throw missing();
    const stream = await args.store.open(ref.id, bounds);
    if (stream === null) throw missing();
    return stream;
  };
  return {
    open,
    bytes: async (ref, range) =>
      concat(await open(ref, range ?? { offset: 0, length: ref.size })),
  };
}
