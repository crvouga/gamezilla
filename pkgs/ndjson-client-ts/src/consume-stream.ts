import { NdjsonStreamDecoder } from '@pkgs/ndjson-shared-ts/decode';
import type { OnNdjsonErrorFrame } from './indexed-collector';
import { IndexedNdjsonCollector } from './indexed-collector';

export type CollectIndexedNdjsonOptions = {
  onErrorFrame?: OnNdjsonErrorFrame;
};

export async function collectIndexedNdjsonStream<T>(
  body: ReadableStream<Uint8Array> | null,
  expected: number,
  options?: CollectIndexedNdjsonOptions
): Promise<T[]> {
  if (body === null) {
    throw new Error(
      `ndjson: response missing body stream (expected=${expected})`
    );
  }
  const collector = new IndexedNdjsonCollector<T>(
    expected,
    options?.onErrorFrame !== undefined
      ? { onErrorFrame: options.onErrorFrame }
      : undefined
  );
  const decoder = new NdjsonStreamDecoder();
  const reader = body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    const frames = decoder.push(value ?? new Uint8Array(0), done === true);
    for (const frame of frames) collector.push(frame as never);
    if (done) break;
  }
  return collector.finalize();
}
