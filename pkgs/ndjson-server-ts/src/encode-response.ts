import { encodeNdjsonFrame } from '@pkgs/ndjson-shared-ts/encode';
import type {
  NdjsonErrorFrame,
  NdjsonFrame,
} from '@pkgs/ndjson-shared-ts/frames';

export type EncodeNdjsonReadableStreamOptions = {
  mapTailError?: (error: unknown) => NdjsonErrorFrame;
};

function defaultMapTailError(error: unknown): NdjsonErrorFrame {
  const message = error instanceof Error ? error.message : String(error);
  return { frame: 'error', index: -1, status: 500, message };
}

export function encodeNdjsonReadableStream<T>(
  frames: AsyncIterable<NdjsonFrame<T>>,
  options?: EncodeNdjsonReadableStreamOptions
): ReadableStream<Uint8Array> {
  const mapTailError = options?.mapTailError ?? defaultMapTailError;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        for await (const frame of frames) {
          controller.enqueue(encoder.encode(encodeNdjsonFrame(frame)));
        }
        controller.close();
      } catch (e: unknown) {
        const tail = mapTailError(e);
        controller.enqueue(encoder.encode(encodeNdjsonFrame(tail)));
        controller.enqueue(encoder.encode(encodeNdjsonFrame({ frame: 'end' })));
        controller.close();
      }
    },
  });
}
