import { treeDigestOfBytes } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import { sourceStream } from '@pkgs/sync-engine-snapshots-client-ts/blob-source';
import type { EngineBlobs } from '@pkgs/sync-engine-snapshots-client-ts/engine-blobs';

async function readAll(
  stream: ReadableStream<Uint8Array>
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    parts.push(next.value);
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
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
