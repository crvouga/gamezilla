import { Decompress } from 'fzstd';

export function zstdDecoded(
  input: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const reader = input.getReader();
  let decompressor: Decompress;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      decompressor = new Decompress((chunk) => {
        if (chunk.byteLength > 0) controller.enqueue(chunk);
      });
    },
    async pull(controller) {
      try {
        const next = await reader.read();
        decompressor.push(next.value ?? new Uint8Array(), next.done);
        if (next.done) {
          reader.releaseLock();
          controller.close();
        }
      } catch (error) {
        await reader.cancel();
        controller.error(error);
      }
    },
    async cancel() {
      await reader.cancel();
    },
  });
}

export function isZstdFile(filename: string): boolean {
  return filename.toLowerCase().endsWith('.zst');
}
