import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { parse } from 'csv-parse';
import { RowPass } from './puzzle-row-pass';
import type { ResolvedSource } from './streaming';
import { ZstdDecodeTransform } from './zstd-decode-transform';

export type IteratePuzzleRowsOptions = {
  onParsedRowCount?: (args: { parsedRows: number }) => void;
  progressEveryDataRows?: number;
};

function isAbortError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const isAbortCode = 'code' in error && error.code === 'ABORT_ERR';
  const isAbortName = 'name' in error && error.name === 'AbortError';
  return isAbortCode || isAbortName;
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
    const fileStream = Readable.from(obj.body);
    const decode = resolved.isZst
      ? new ZstdDecodeTransform()
      : new PassThrough();
    const parser = parse({
      columns: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    });

    const pass = new RowPass(onRow, options);
    try {
      await pipeline(fileStream, decode, parser, (records) =>
        pass.consume(records)
      );
    } catch (err) {
      if (pass.failed) throw pass.rowCallbackError;
      if (pass.stopRequested && isAbortError(err)) return;
      throw err;
    }
    if (pass.failed) throw pass.rowCallbackError;
  }
}
