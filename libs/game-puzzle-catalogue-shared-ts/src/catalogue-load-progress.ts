import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { catalogueLoadId } from './catalogue-load';

export type CatalogueLoadProgress = {
  readonly sourceEtag: string | null;
  readonly cursor: string | null;
  readonly finishedAt: string | null;
};

type ProgressRow = {
  readonly source_etag: string | null;
  readonly cursor: string | null;
  readonly finished_at: string | Date | null;
};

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

export async function recordCatalogueLoadProgress(
  db: Pick<SqlClient, 'run'>,
  args: {
    readonly namespace: string;
    readonly progress: CatalogueLoadProgress & { readonly sourceEtag: string };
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
