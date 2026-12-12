import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type CatalogueLoadJob = {
  readonly id: string;
  readonly requested_by: string;
  readonly object_key: string;
  readonly total_chunks: number;
  readonly completed_chunks: number;
};

export function lockCatalogueLoad(
  tx: SqlTx,
  uploadId: string
): Promise<CatalogueLoadJob[]> {
  return tx.query(sql<CatalogueLoadJob>`
    SELECT id, requested_by, object_key, total_chunks, completed_chunks
    FROM chess_puzzle_load
    WHERE source_etag = ${uploadId} AND status = 'adding'
      AND deleted_at IS NULL
    FOR UPDATE
  `);
}
