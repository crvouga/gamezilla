import type { BlobRefusalCode } from '@pkgs/sync-engine-shared-ts/failures';

export const BLOB_CHUNK_BYTES = 256 * 1024;

export const MAX_BLOB_BYTES = 2 * 1024 * 1024 * 1024;

export const MAX_BLOB_RANGE_BYTES = 32 * 1024 * 1024;

export const MAX_BLOB_CHUNKS = MAX_BLOB_BYTES / BLOB_CHUNK_BYTES;

export const MAX_ACTOR_BLOB_BYTES = 2 * MAX_BLOB_BYTES;

export const MAX_ACTOR_BLOBS = 32;

export const MAX_STAGED_BLOB_BYTES = 2 * MAX_BLOB_BYTES;

export const UPLOAD_CONCURRENCY = 3;

export const UNREFERENCED_BLOB_TTL_MS = 24 * 60 * 60 * 1000;

export const SETTLED_BLOB_RETENTION_MS = 24 * 60 * 60 * 1000;

export const STAGED_ORPHAN_TTL_MS = 24 * 60 * 60 * 1000;

export const PRUNE_BLOB_BATCH = 20;

export function chunkCountOf(size: number): number {
  return Math.ceil(size / BLOB_CHUNK_BYTES);
}

export function chunkLengthOf(size: number, index: number): number {
  return Math.min(BLOB_CHUNK_BYTES, size - index * BLOB_CHUNK_BYTES);
}

export const BLOB_HEADERS = {
  size: 'x-blob-size',
  contentType: 'x-blob-content-type',
  sha256: 'x-blob-sha256',
  chunkSha256: 'x-chunk-sha256',
} as const;

export type BlobDeclaration = {
  readonly size: number;
  readonly contentType: string;
  readonly sha256: string;
};

export type BlobUploadStatus = {
  readonly state: 'unknown' | 'uploading' | 'ready';
  readonly received: readonly number[];
};

export type BlobRefusalBody = {
  readonly error: 'blob';
  readonly code: BlobRefusalCode;
};

export type BlobChunkUpload = {
  readonly id: string;
  readonly index: number;
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly declaration: BlobDeclaration;
};

export type BlobTransport = {
  readonly putChunk: (chunk: BlobChunkUpload) => Promise<void>;
  readonly status: (id: string) => Promise<BlobUploadStatus>;
  readonly complete: (id: string) => Promise<void>;
};
