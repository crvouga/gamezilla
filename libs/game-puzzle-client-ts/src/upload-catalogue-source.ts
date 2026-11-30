import { CATALOGUE_UPLOAD_MAX_CHUNKS } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { catalogueCsvParts } from './catalogue-csv-parts';
import { catalogueFileStream } from './catalogue-file-stream';

type UploadPart = (
  uploadId: string,
  part: number,
  csv: string,
  signal: AbortSignal
) => Promise<void>;

/** Upload `file` part by part; the number of parts sent. */
export async function uploadCatalogueSource(
  file: File,
  source: Pick<PuzzleCatalogueSource, 'name' | 'acceptsHeader'>,
  options: {
    uploadId: string;
    signal: AbortSignal;
    onProgress: (rows: number) => void;
    onFileProgress?: (fraction: number) => void;
  },
  upload: UploadPart
): Promise<number> {
  let chunks = 0;
  let rows = 0;
  let consumed = 0;
  const input = catalogueFileStream(file, source.name, (bytes) => {
    consumed = bytes;
  });
  for await (const part of catalogueCsvParts(input, source)) {
    options.signal.throwIfAborted();
    if (chunks >= CATALOGUE_UPLOAD_MAX_CHUNKS)
      throw new Error('The CSV is too large. Split it into smaller files.');
    await upload(options.uploadId, chunks, part.csv, options.signal);
    chunks += 1;
    rows += part.rows;
    options.onProgress(rows);
    // Reserve completion for publishing the shared manifest after all parts.
    options.onFileProgress?.(Math.min(consumed / Math.max(file.size, 1), 0.99));
  }
  options.signal.throwIfAborted();
  if (chunks === 0) throw new Error('The CSV has a header but no puzzles.');
  return chunks;
}
