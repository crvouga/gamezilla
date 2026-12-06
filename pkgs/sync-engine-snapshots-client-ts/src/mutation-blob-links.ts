import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { collectBlobRefs } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { BLOB_REFUSAL_MESSAGES } from '@pkgs/sync-engine-shared-ts/failures';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { readStagedBlob } from './staged-blobs';

export type LinkRequest = {
  readonly mutationId: string;
  readonly args: unknown;
  readonly acceptsBlobs: boolean;
  readonly nowMs: number;
};

export async function linkMutationBlobs(
  tx: Pick<SqlClient, 'query' | 'run'>,
  request: LinkRequest
): Promise<void> {
  const refs = collectBlobRefs(request.args);
  if (refs.length === 0) return;
  if (!request.acceptsBlobs)
    throw new MutationError(
      'INVALID_ARGS',
      'Only server-executed mutations accept files.'
    );
  const at = new Date(request.nowMs).toISOString();
  for (const ref of refs) {
    const staged = await readStagedBlob(tx, ref.id);
    if (
      staged === undefined ||
      staged.state === 'failed' ||
      staged.state === 'staging' ||
      Number(staged.size) !== ref.size ||
      staged.sha256 !== ref.sha256 ||
      staged.content_type !== ref.contentType
    )
      throw new MutationError(
        'blob_missing',
        BLOB_REFUSAL_MESSAGES.blob_missing
      );
  }
  const rows = refs.map((ref) => [
    `${request.mutationId}:${ref.id}`,
    request.mutationId,
    ref.id,
    at,
    at,
    null,
  ]);
  await runSqlChunks(rows, 100, async (chunk) => {
    await tx.run(sql`
      INSERT INTO sync_engine_staged_mutation_blobs (
        id, mutation_id, blob_id, created_at, updated_at, deleted_at
      ) VALUES ${bulk(chunk)}
      ON CONFLICT (mutation_id, blob_id) DO NOTHING
    `);
  });
}
