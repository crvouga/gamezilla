/**
 * A game's own catalogue tooling (a command-line seed of its source file)
 * keeps its place in the game's load row, so the next run resumes where the
 * last one stopped and skips a file it already finished. The row stays the
 * framework's: tooling reads and records progress only through here.
 */

import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { catalogueLoadId } from './catalogue-load';

/** How far a game's catalogue load got through which file. */
export type CatalogueLoadProgress = {
  /** The loaded file's version (its `ETag`), when known. */
  readonly sourceEtag: string | null;
  /** The last puzzle id written, in file order. */
  readonly cursor: string | null;
  /** When a full pass over `sourceEtag` finished. */
  readonly finishedAt: string | null;
};

type ProgressRow = {
  readonly source_etag: string | null;
  readonly cursor: string | null;
  /** Postgres hands a timestamp back as a `Date`. */
  readonly finished_at: string | Date | null;
};

/** The progress of the load of the game whose puzzles are in `namespace`. */
export async function readCatalogueLoadProgress(
  db: Pick<SqlClient, 'query'>,
  namespace: string
): Promise<CatalogueLoadProgress | null> {
  const rows = await db.query(
    sql<ProgressRow>`
      SELECT source_etag, cursor, finished_at
      FROM chess_puzzle_load
      WHERE id = ${catalogueLoadId(namespace)}
      LIMIT 1
    `
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    sourceEtag: row.source_etag,
    cursor: row.cursor,
    finishedAt:
      row.finished_at === null ? null : new Date(row.finished_at).toISOString(),
  };
}

/** Records `progress` on the load of the game whose puzzles are in `namespace`. */
export async function recordCatalogueLoadProgress(
  db: Pick<SqlClient, 'run'>,
  args: {
    readonly namespace: string;
    readonly progress: CatalogueLoadProgress & { readonly sourceEtag: string };
    /** ISO time of the write. */
    readonly at: string;
  }
): Promise<void> {
  const { sourceEtag, cursor, finishedAt } = args.progress;
  await db.run(sql<void>`
    INSERT INTO chess_puzzle_load (
      id,
      created_at,
      updated_at,
      source_etag,
      cursor,
      finished_at
    )
    VALUES (
      ${catalogueLoadId(args.namespace)},
      ${args.at},
      ${args.at},
      ${sourceEtag},
      ${cursor},
      ${finishedAt}
    )
    ON CONFLICT (id) DO UPDATE SET
      source_etag = excluded.source_etag,
      cursor = excluded.cursor,
      finished_at = excluded.finished_at,
      updated_at = excluded.updated_at
  `);
}
