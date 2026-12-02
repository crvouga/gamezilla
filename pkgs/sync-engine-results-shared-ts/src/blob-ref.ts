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

function hasBlobKeys(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value).sort();
  return (
    keys.length === BLOB_KEYS.length &&
    keys.every((key, index) => key === BLOB_KEYS[index])
  );
}

function matches(value: unknown, pattern: RegExp): boolean {
  return typeof value === 'string' && pattern.test(value);
}

function isBlobSize(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_BLOB_BYTES
  );
}

export function isBlobRef(value: unknown): value is BlobRef {
  return (
    isRecord(value) &&
    hasBlobKeys(value) &&
    matches(value['id'], BLOB_ID_PATTERN) &&
    isBlobSize(value['size']) &&
    matches(value['contentType'], CONTENT_TYPE_PATTERN) &&
    matches(value['sha256'], SHA256_PATTERN)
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

type ScanNode = { readonly value: unknown; readonly depth: number };

function childValues(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  return isRecord(value) ? Object.values(value) : [];
}

function scanChildren(node: ScanNode): readonly ScanNode[] {
  const { value, depth } = node;
  if (depth > MAX_SCAN_DEPTH || isBlobRef(value)) return [];
  return childValues(value).map((child) => ({
    value: child,
    depth: depth + 1,
  }));
}

export function collectBlobRefs(value: unknown): readonly BlobRef[] {
  const found = new Map<string, BlobRef>();
  const pending: ScanNode[] = [{ value, depth: 0 }];
  for (let visited = 0; visited < MAX_SCAN_NODES; visited++) {
    const node = pending.pop();
    if (node === undefined) break;
    if (node.depth <= MAX_SCAN_DEPTH && isBlobRef(node.value))
      found.set(JSON.stringify(node.value), node.value);
    pending.push(...scanChildren(node).toReversed());
  }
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
