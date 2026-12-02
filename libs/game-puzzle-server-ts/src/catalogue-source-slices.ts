import {
  CatalogueSourceError,
  MAX_RECORD_BYTES,
  scanCsvRecords,
  verifiedCatalogueHeader,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-csv-scan';
import {
  CATALOGUE_UPLOAD_MAX_BYTES,
  CATALOGUE_UPLOAD_MAX_CHUNKS,
  catalogueSourcePartKey,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type {
  BlobReader,
  BlobRef,
} from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { z } from 'zod';

export const SLICE_BYTES = 8 * 1024 * 1024;
export const ROWS_PER_PART = 250;

const WRITE_CONCURRENCY = 8;

export const sliceCheckpointSchema = z.object({
  offset: z.number().int().min(0),
  nextPart: z.number().int().min(0).max(CATALOGUE_UPLOAD_MAX_CHUNKS),
  header: z.string().nullable(),
});
export type SliceCheckpoint = z.infer<typeof sliceCheckpointSchema>;

export const FIRST_SLICE: SliceCheckpoint = {
  offset: 0,
  nextPart: 0,
  header: null,
};

export type SliceSource = Pick<
  PuzzleCatalogueSource,
  'key' | 'name' | 'acceptsHeader'
>;

export type SliceRequest = {
  readonly source: SliceSource;
  readonly fileId: string;
  readonly file: BlobRef;
  readonly blobs: BlobReader;
  readonly objects: ObjectStore;
  readonly from: SliceCheckpoint;
  readonly sliceBytes: number;
};

const encoder = new TextEncoder();

function partCsv(header: string, rows: readonly string[]): Uint8Array {
  const bytes = encoder.encode(`${header}\n${rows.join('\n')}\n`);
  if (bytes.byteLength > CATALOGUE_UPLOAD_MAX_BYTES)
    throw new CatalogueSourceError(
      'The CSV contains an oversized source part.'
    );
  return bytes;
}

async function writeAll(
  tasks: readonly (() => Promise<void>)[]
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let claimed = 0; claimed < tasks.length; claimed += 1) {
      const task = tasks[next];
      next += 1;
      if (task === undefined) return;
      await task();
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(WRITE_CONCURRENCY, tasks.length) }, worker)
  );
}

export function groupRows(
  rows: readonly string[],
  size: number
): readonly (readonly string[])[] {
  const groups: string[][] = [];
  const count = Math.ceil(rows.length / size);
  for (let group = 0; group < count; group += 1)
    groups.push(rows.slice(group * size, (group + 1) * size));
  return groups;
}

export async function runSlice(
  request: SliceRequest,
  rowsPerPart: number = ROWS_PER_PART
): Promise<SliceCheckpoint> {
  const { from, file } = request;
  const length = Math.min(
    request.sliceBytes + MAX_RECORD_BYTES + 1,
    file.size - from.offset
  );
  const bytes = await request.blobs.bytes(file, {
    offset: from.offset,
    length,
  });
  const scan = scanCsvRecords(bytes, {
    limit: request.sliceBytes,
    final: from.offset + length >= file.size,
  });
  const header =
    from.header ?? verifiedCatalogueHeader(request.source, scan.records[0]);
  const rows = from.header === null ? scan.records.slice(1) : scan.records;
  const groups = groupRows(rows, rowsPerPart);
  if (from.nextPart + groups.length > CATALOGUE_UPLOAD_MAX_CHUNKS)
    throw new CatalogueSourceError(
      'The CSV is too large. Split it into smaller files.'
    );
  await writeAll(
    groups.map(
      (group, position) => () =>
        request.objects.put(
          catalogueSourcePartKey(
            request.source.key,
            request.fileId,
            from.nextPart + position
          ),
          partCsv(header, group),
          'text/csv'
        )
    )
  );
  return {
    offset: from.offset + scan.end,
    nextPart: from.nextPart + groups.length,
    header,
  };
}

export function csvPartsOf(
  bytes: Uint8Array,
  source: SliceSource,
  rowsPerPart: number = ROWS_PER_PART
): readonly string[] {
  const scan = scanCsvRecords(bytes, {
    limit: Number.POSITIVE_INFINITY,
    final: true,
  });
  const header = verifiedCatalogueHeader(source, scan.records[0]);
  return groupRows(scan.records.slice(1), rowsPerPart).map((group) =>
    new TextDecoder().decode(partCsv(header, group))
  );
}
