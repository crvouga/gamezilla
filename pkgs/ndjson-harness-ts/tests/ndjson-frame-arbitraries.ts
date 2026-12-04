import type {
  NdjsonEndFrame,
  NdjsonErrorFrame,
  NdjsonFrame,
  NdjsonResultFrame,
} from '@pkgs/ndjson-shared-ts/frames';
import { arbJsonObject, arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';

const arbIndex = (maxIndex: number): fc.Arbitrary<number> =>
  fc.integer({ min: -1, max: maxIndex });

export const arbNdjsonResultFrame = (
  maxIndex = 64
): fc.Arbitrary<NdjsonResultFrame> =>
  fc.record({
    frame: fc.constant('result' as const),
    index: arbIndex(maxIndex),
    result: arbJsonValue(2),
  });

export const arbNdjsonErrorFrame = (
  maxIndex = 64
): fc.Arbitrary<NdjsonErrorFrame> =>
  fc.record(
    {
      frame: fc.constant('error' as const),
      index: arbIndex(maxIndex),
      status: fc.integer({ min: 400, max: 599 }),
      message: fc.string({ unit: 'binary', maxLength: 40 }),
      kind: fc.stringMatching(/^[a-z]{1,8}$/),
      context: arbJsonObject(1),
    },
    { requiredKeys: ['frame', 'index', 'status', 'message'] }
  );

export const arbNdjsonEndFrame = (): fc.Arbitrary<NdjsonEndFrame> =>
  fc.constant({ frame: 'end' as const });

export const arbNdjsonFrame = (maxIndex = 64): fc.Arbitrary<NdjsonFrame> =>
  fc.oneof(
    arbNdjsonResultFrame(maxIndex),
    arbNdjsonErrorFrame(maxIndex),
    arbNdjsonEndFrame()
  );

export function splitBytes(bytes: Uint8Array, cuts: number[]): Uint8Array[] {
  const sortedCuts = cuts
    .map((c) => c % (bytes.byteLength + 1))
    .sort((a, b) => a - b);
  const chunks: Uint8Array[] = [];
  let start = 0;
  for (const end of [...sortedCuts, bytes.byteLength]) {
    if (end > start) chunks.push(bytes.subarray(start, end));
    start = end;
  }
  return chunks;
}

export function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}
