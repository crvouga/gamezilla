import type { CatalogueRow } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type {
  DatabaseSeeder,
  DatabaseSeederContext,
} from '@pkgs/db-migrate-shared-ts/database-seeder';
import { readUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { parse } from 'csv-parse/sync';
import { PuzzleSeedFastPath } from './fast-path';
import { CHESS_PUZZLES_LOAD_FILE_RELATIVE } from './load-file-constants';
import type { PuzzleSkipReason } from './puzzle-ingest';
import { PuzzleIngestTally } from './puzzle-ingest';

const BATCH_SIZE = 250;

export type ChessPuzzleLoadFileSeederArgs = {
  readonly loadFileStore: ObjectStore;
  readonly loadFileKey?: string;
  readonly createId: CreateId;
  readonly now: Clock['now'];
};

export type PuzzleIngestSummary = {
  readonly parsedRows: number;
  readonly validRows: number;
  readonly rowsInserted: number;
  readonly skipped: Readonly<Record<PuzzleSkipReason, number>>;
};

function batchesOf<T>(items: readonly T[], size: number): T[][] {
  const batchCount = Math.ceil(items.length / size);
  return Array.from({ length: batchCount }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );
}

export class ChessPuzzleLoadFileSeeder implements DatabaseSeeder {
  readonly #loadFileStore: ObjectStore;
  readonly #loadFileKey: string;
  readonly #createId: CreateId;
  readonly #now: Clock['now'];

  constructor(args: ChessPuzzleLoadFileSeederArgs) {
    this.#loadFileStore = args.loadFileStore;
    this.#loadFileKey = args.loadFileKey ?? CHESS_PUZZLES_LOAD_FILE_RELATIVE;
    this.#createId = args.createId;
    this.#now = args.now;
  }

  async seed(ctx: DatabaseSeederContext): Promise<void> {
    const summary = await this.ingest(ctx);
    ctx.logger.info('chess-puzzle-load-file: seed complete', {
      loadFileKey: this.#loadFileKey,
      ...summary,
    });
  }

  async ingest(ctx: DatabaseSeederContext): Promise<PuzzleIngestSummary> {
    const text = await readUtf8(this.#loadFileStore, this.#loadFileKey);
    if (text === null) {
      throw new Error(`chess puzzle load file not found: ${this.#loadFileKey}`);
    }
    const records = parse<Record<string, unknown>>(text, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    });

    const tally = new PuzzleIngestTally();
    const rows: CatalogueRow[] = [];
    for (const record of records) {
      const row = tally.accept(record);
      if (row !== null) rows.push(row);
    }

    const fastPath = new PuzzleSeedFastPath(ctx.sqlClient);
    for (const batch of batchesOf(rows, BATCH_SIZE)) {
      const outcome = await fastPath.insertPuzzleTableRows(batch, {
        createId: this.#createId,
        now: this.#now,
      });
      tally.recordInsert(outcome);
    }
    return {
      parsedRows: records.length,
      validRows: tally.accepted,
      rowsInserted: tally.inserted,
      skipped: tally.skipped(),
    };
  }
}
