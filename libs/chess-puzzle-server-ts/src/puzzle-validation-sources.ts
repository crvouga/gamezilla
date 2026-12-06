import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { retrySqlBounded } from '@pkgs/sql-root-shared-ts/sql-batches';

import { PuzzleRowIterator } from './puzzle-row-iterator';
import type { PuzzleValidationReport } from './puzzle-validation-report';
import type { ResolvedSource } from './streaming';

const DB_PAGE_SIZE = 5000;
const MAX_TABLE_PAGES = 1_000_000;

type StoredPuzzleRow = {
  readonly id: string;
  readonly fen: string;
  readonly moves: string;
  readonly rating: number;
  readonly rating_deviation: number;
  readonly popularity: number;
  readonly nb_plays: number;
  readonly themes: unknown;
  readonly game_url: string | null;
  readonly opening_tags: unknown;
};

export async function validatePuzzleArchive(
  resolved: ResolvedSource,
  report: PuzzleValidationReport
): Promise<void> {
  await new PuzzleRowIterator().iterate(resolved, async (record) => {
    report.add(resolved.displayPath, record);
    return true;
  });
}

export async function validatePuzzleTable(
  db: Pick<SqlTx, 'query'>,
  report: PuzzleValidationReport,
  pageSize: number = DB_PAGE_SIZE
): Promise<void> {
  let after = '';
  const completed = await retrySqlBounded(MAX_TABLE_PAGES, async () => {
    const rows = await db.query(sql<StoredPuzzleRow>`
      SELECT id, fen, moves, rating, rating_deviation, popularity, nb_plays,
        themes, game_url, opening_tags
      FROM chess_puzzles
      WHERE deleted_at IS NULL AND id > ${after}
      ORDER BY id ASC
      LIMIT ${pageSize}
    `);
    for (const row of rows) report.add('chess_puzzles', row);
    const last = rows.at(-1);
    if (last === undefined || rows.length < pageSize) {
      return { done: true, value: true };
    }
    after = last.id;
    return { done: false };
  });
  if (completed === undefined) {
    assert.fail('chess_puzzles validation exceeded the page bound', {
      maxTablePages: MAX_TABLE_PAGES,
    });
  }
}
