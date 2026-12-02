import {
  CatalogueSourceError,
  MAX_RECORD_BYTES,
  readCsvHeader,
  verifiedCatalogueHeader,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-csv-scan';
import {
  isZstdFile,
  zstdDecoded,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-zstd-stream';
import { boundedAttemptsAsync } from '@pkgs/async-root-shared-ts/bounded-iteration';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { readCatalogueFile } from './catalogue-file-reading';

const MAX_HEADER_READS = MAX_RECORD_BYTES + 2;

type HeaderSource = Pick<PuzzleCatalogueSource, 'name' | 'acceptsHeader'>;

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function abortable(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal
): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (signal.aborted) {
        await reader.cancel();
        controller.error(signal.reason);
        return;
      }
      const next = await reader.read();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel: () => reader.cancel(),
  });
}

function headerChecked(
  stream: ReadableStream<Uint8Array>,
  source: HeaderSource
): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  const held: Uint8Array[] = [];
  let checked = false;
  const readUntilHeader = async (): Promise<Uint8Array | undefined> => {
    const next = await reader.read();
    if (!next.done) held.push(next.value);
    const bytes = joined(held);
    const header = readCsvHeader(
      bytes.subarray(0, MAX_RECORD_BYTES + 1),
      next.done
    );
    if (header.state !== 'ready') return undefined;
    verifiedCatalogueHeader(source, header.record);
    checked = true;
    held.length = 0;
    return bytes;
  };
  const checkHeader = async (): Promise<Uint8Array> => {
    const bytes = await boundedAttemptsAsync(MAX_HEADER_READS, readUntilHeader);
    if (bytes === undefined)
      throw new CatalogueSourceError('The CSV contains an oversized record.');
    return bytes;
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!checked) {
        controller.enqueue(await checkHeader());
        return;
      }
      const next = await reader.read();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    cancel: () => reader.cancel(),
  });
}

export function catalogueSourceStream(
  file: File,
  source: HeaderSource,
  signal: AbortSignal
): ReadableStream<Uint8Array> {
  const read = abortable(readCatalogueFile(file, source.name), signal);
  return headerChecked(
    isZstdFile(file.name) ? zstdDecoded(read) : read,
    source
  );
}
