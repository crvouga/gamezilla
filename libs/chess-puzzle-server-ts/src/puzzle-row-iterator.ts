import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { parse } from 'csv-parse';
import type { ResolvedSource } from './streaming';
import { ZstdDecodeTransform } from './zstd-decode-transform';

export type IteratePuzzleRowsOptions = {
  onParsedRowCount?: (args: { parsedRows: number }) => void;
  progressEveryDataRows?: number;
};

function isAbortError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const e = error as { code?: unknown; name?: unknown };
  return e.code === 'ABORT_ERR' || e.name === 'AbortError';
}

export class PuzzleRowIterator {
  async iterate(
    resolved: ResolvedSource,
    onRow: (row: Record<string, unknown>) => Promise<boolean>,
    options?: IteratePuzzleRowsOptions
  ): Promise<void> {
    const obj = await resolved.store.get(resolved.key);
    assert.defined(obj, 'seed:puzzles: resolved source disappeared', {
      key: resolved.key,
      displayPath: resolved.displayPath,
    });
    const fileStream = Readable.fromWeb(
      obj.body as unknown as NodeReadableStream
    );
    const decode = resolved.isZst
      ? new ZstdDecodeTransform()
      : new PassThrough();
    const parser = parse({
      columns: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    });

    const every = options?.progressEveryDataRows ?? 25_000;
    let parsedRows = 0;
    let stopRequested = false;
    let rowCallbackError: unknown = null;
    try {
      await pipeline(
        fileStream,
        decode,
        parser,
        async (records: AsyncIterable<Record<string, unknown>>) => {
          for await (const record of records) {
            parsedRows += 1;
            if (
              options?.onParsedRowCount !== undefined &&
              parsedRows % every === 0
            ) {
              options.onParsedRowCount({ parsedRows });
            }
            let cont: boolean;
            try {
              cont = await onRow(record);
            } catch (err) {
              rowCallbackError = err;
              stopRequested = true;
              return;
            }
            if (!cont) {
              stopRequested = true;
              return;
            }
          }
        }
      );
    } catch (err) {
      if (rowCallbackError !== null) throw rowCallbackError;
      if (stopRequested && isAbortError(err)) return;
      throw err;
    }
    if (rowCallbackError !== null) throw rowCallbackError;
  }
}
