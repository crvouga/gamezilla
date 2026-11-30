import { Decompress } from 'fzstd';
import { readCatalogueFile } from './catalogue-file-reading';

/** A chosen file's bytes; streaming Zstandard keeps a whole database out of memory. */
export function catalogueFileStream(
  file: File,
  name: string,
  onRead?: (bytes: number) => void
): ReadableStream<Uint8Array> {
  const input = readCatalogueFile(file, name, onRead);
  if (!file.name.toLowerCase().endsWith('.zst')) return input;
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
