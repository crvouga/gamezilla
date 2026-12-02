import { NdjsonStreamDecoder } from '@pkgs/ndjson-shared-ts/decode';
import type { NdjsonFrame } from '@pkgs/ndjson-shared-ts/frames';
import type { OnNdjsonErrorFrame } from './indexed-collector';
import { IndexedNdjsonCollector } from './indexed-collector';

export type CollectIndexedNdjsonOptions = {
  onErrorFrame?: OnNdjsonErrorFrame;
};

export type ParseNdjsonResult<T> = (raw: unknown) => T;

// A response body is read chunk by chunk until the stream reports done; the
// bound is the largest count a JavaScript number can index, so it never trips
// on a real body while keeping the read loop a bounded iteration.
const MAX_STREAM_READS = Number.MAX_SAFE_INTEGER;

function withParsedResult<T>(
  frame: NdjsonFrame,
  parseResult: ParseNdjsonResult<T>
): NdjsonFrame<T> {
  if (frame.frame !== 'result') return frame;
  return {
    frame: 'result',
    index: frame.index,
    result: parseResult(frame.result),
  };
}

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: NdjsonStreamDecoder,
  onFrame: (frame: NdjsonFrame) => void
): Promise<boolean> {
  const { value, done } = await reader.read();
  const frames = decoder.push(value ?? new Uint8Array(0), done === true);
  for (const frame of frames) onFrame(frame);
  return done === true;
}

export async function collectIndexedNdjsonStream<T>(
  body: ReadableStream<Uint8Array> | null,
  expected: number,
  parseResult: ParseNdjsonResult<T>,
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
  const onFrame = (frame: NdjsonFrame): void =>
    collector.push(withParsedResult(frame, parseResult));
  for (let reads = 0; reads < MAX_STREAM_READS; reads++) {
    if (await readChunk(reader, decoder, onFrame)) return collector.finalize();
  }
  throw new Error(
    `ndjson: stream exceeded ${MAX_STREAM_READS} reads without completing (expected=${expected})`
  );
}
