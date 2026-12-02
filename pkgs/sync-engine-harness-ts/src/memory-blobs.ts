import { treeDigestOfBytes } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import { MAX_BLOB_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import { sourceStream } from '@pkgs/sync-engine-snapshots-client-ts/blob-source';
import type { EngineBlobs } from '@pkgs/sync-engine-snapshots-client-ts/engine-blobs';

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(
    parts.reduce((total, part) => total + part.byteLength, 0)
  );
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

async function readAll(
  stream: ReadableStream<Uint8Array>
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (let read = 0; read < MAX_BLOB_BYTES; read++) {
    const next = await reader.read();
    if (next.done) return joined(parts);
    parts.push(next.value);
  }
  throw new RangeError('memory blob stream exceeds the blob size limit');
}

export function createMemoryBlobs(): EngineBlobs {
  let count = 0;
  return {
    put: async (source, options) => {
      const bytes = await readAll(sourceStream(source));
      count += 1;
      return {
        id: `memory-blob-${String(count)}`,
        size: bytes.byteLength,
        contentType: options.contentType,
        sha256: treeDigestOfBytes(bytes),
      };
    },
  };
}
