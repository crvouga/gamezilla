import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { BlobRefusalCode } from '@pkgs/sync-engine-shared-ts/failures';
import { MAX_BLOB_BYTES } from './blob-wire';

export type BlobRef = {
  readonly id: string;
  readonly size: number;
  readonly contentType: string;
  readonly sha256: string;
};

export type BlobBounds = {
  readonly maxBytes: number;
  readonly contentTypes: readonly string[];
};

export const CONTENT_TYPE_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/;

const BLOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const BLOB_KEYS = ['contentType', 'id', 'sha256', 'size'];
const MAX_SCAN_DEPTH = 8;
const MAX_SCAN_NODES = 2_000;
const MALFORMED_REFERENCE = 'The file reference is not valid.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isBlobRef(value: unknown): value is BlobRef {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value).sort();
  return (
    keys.length === BLOB_KEYS.length &&
    keys.every((key, index) => key === BLOB_KEYS[index]) &&
    typeof value['id'] === 'string' &&
    BLOB_ID_PATTERN.test(value['id']) &&
    typeof value['size'] === 'number' &&
    Number.isInteger(value['size']) &&
    value['size'] >= 1 &&
    value['size'] <= MAX_BLOB_BYTES &&
    typeof value['contentType'] === 'string' &&
    CONTENT_TYPE_PATTERN.test(value['contentType']) &&
    typeof value['sha256'] === 'string' &&
    SHA256_PATTERN.test(value['sha256'])
  );
}

export function blobBoundsRefusal(
  ref: BlobRef,
  bounds: BlobBounds
): BlobRefusalCode | null {
  if (ref.size > bounds.maxBytes) return 'blob_too_large';
  if (!bounds.contentTypes.includes(ref.contentType)) return 'blob_type';
  return null;
}

export type BlobIssueSink = {
  readonly addIssue: (issue: {
    readonly code: 'custom';
    readonly message: string;
  }) => void;
};

export function blobField(
  bounds: BlobBounds
): (value: unknown, ctx: BlobIssueSink) => void {
  assert.ok(
    Number.isInteger(bounds.maxBytes) &&
      bounds.maxBytes > 0 &&
      bounds.maxBytes <= MAX_BLOB_BYTES,
    `blobField: maxBytes must be within 1..${String(MAX_BLOB_BYTES)}`
  );
  assert.ok(
    bounds.contentTypes.length > 0 &&
      bounds.contentTypes.every((type) => CONTENT_TYPE_PATTERN.test(type)),
    'blobField: contentTypes must be lower-case media types'
  );
  return (value, ctx) => {
    if (!isBlobRef(value)) {
      ctx.addIssue({ code: 'custom', message: MALFORMED_REFERENCE });
      return;
    }
    const refusal = blobBoundsRefusal(value, bounds);
    if (refusal !== null) ctx.addIssue({ code: 'custom', message: refusal });
  };
}

export function collectBlobRefs(value: unknown): readonly BlobRef[] {
  const found = new Map<string, BlobRef>();
  let visited = 0;
  const visit = (node: unknown, depth: number): void => {
    visited += 1;
    if (visited > MAX_SCAN_NODES || depth > MAX_SCAN_DEPTH) return;
    if (isBlobRef(node)) {
      found.set(JSON.stringify(node), node);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (isRecord(node))
      for (const child of Object.values(node)) visit(child, depth + 1);
  };
  visit(value, 0);
  return [...found.values()];
}

export type BlobRange = {
  readonly offset: number;
  readonly length: number;
};

export type BlobStore = {
  readonly putChunk: (
    blobId: string,
    index: number,
    bytes: Uint8Array
  ) => Promise<void>;
  readonly open: (
    blobId: string,
    range: BlobRange
  ) => Promise<ReadableStream<Uint8Array> | null>;
  readonly delete: (blobId: string) => Promise<void>;
};

export type BlobReader = {
  readonly open: (
    ref: BlobRef,
    range?: BlobRange
  ) => Promise<ReadableStream<Uint8Array>>;
  readonly bytes: (ref: BlobRef, range?: BlobRange) => Promise<Uint8Array>;
};
