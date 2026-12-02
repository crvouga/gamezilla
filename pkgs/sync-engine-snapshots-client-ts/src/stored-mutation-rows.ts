import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationRequestItem } from '@pkgs/sync-engine-shared-ts/v2';

export type StoredMutation = {
  readonly id: string;
  readonly name: string;
  readonly args: string;
  readonly client_id: string;
  readonly seq: number;
  readonly created_at: string;
  readonly origin_traceparent: string | null;
  readonly origin_session_id: string | null;
  readonly origin_build_sha: string | null;
};

export function toWireRow(row: StoredMutation): MutationRequestItem {
  return {
    id: row.id,
    name: row.name,
    args: row.args,
    clientId: row.client_id,
    seq: row.seq,
    createdAt: row.created_at,
    originTraceparent: row.origin_traceparent,
    ...(row.origin_session_id === null || row.origin_build_sha === null
      ? {}
      : {
          correlation: {
            sessionId: row.origin_session_id,
            buildSha: row.origin_build_sha,
          },
        }),
  };
}

export async function readPending(
  db: SqlClient,
  clientId: string,
  limit: number
): Promise<readonly StoredMutation[]> {
  const rows = await db.query(sql<StoredMutation>`
    SELECT id, name, args, client_id, seq, created_at, origin_traceparent,
      origin_session_id, origin_build_sha
    FROM sync_engine_mutations
    WHERE client_id = ${clientId}
      AND deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM sync_engine_staged_mutation_blobs l
        JOIN sync_engine_staged_blobs b ON b.blob_id = l.blob_id
        WHERE l.mutation_id = sync_engine_mutations.id AND b.state <> ${'ready'}
      )
    ORDER BY seq ASC
    LIMIT ${limit}
  `);
  for (const row of rows) {
    assert.ok(row.id.length > 0, 'sync_engine_mutations id must be non-empty');
    assert.ok(row.seq > 0, 'sync_engine_mutations seq must be positive');
  }
  return rows;
}
