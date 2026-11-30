import { requireInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import {
  CATALOGUE_UPLOAD_MAX_CHUNKS,
  CatalogueLoadRequested,
  catalogueCountSql,
  catalogueLoadId,
  catalogueNamespaceSchema,
  catalogueSourceIdSchema,
  catalogueSourceKeySchema,
  catalogueSourcePartKey,
} from './catalogue-load';

/**
 * Start loading a saved catalogue file into this environment, unless the
 * game's last load is still adding. The worker loads it part by part.
 */
export const startCatalogueLoad = defineMutation({
  name: 'startPuzzleImport',
  pendingUx: 'pending',
  requiresOnline: true,
  args: z.object({
    namespace: catalogueNamespaceSchema,
    source: catalogueSourceKeySchema,
    uploadId: catalogueSourceIdSchema,
    sourceId: catalogueSourceIdSchema,
    filename: z.string().min(1).max(255),
    chunks: z.number().int().min(1).max(CATALOGUE_UPLOAD_MAX_CHUNKS),
  }),
  async run(ctx, args) {
    await requireInMutation(ctx, PERMISSION.puzzlesManage);
    const id = catalogueLoadId(args.namespace);
    const counts = await ctx.tx.query(catalogueCountSql(args.namespace));
    const poolRows = Number(counts[0]?.count ?? 0);
    // The game's one row serializes simultaneous starts, an empty catalogue included.
    await ctx.tx.run(sql`
      INSERT INTO chess_puzzle_load (id, source_etag, status, requested_by, object_key,
        processed_rows, inserted_rows, failed_rows, updated_rows, duplicate_rows,
        total_chunks, completed_chunks, cursor, error, finished_at, pool_rows)
      VALUES (${id}, ${args.uploadId}, 'adding', ${ctx.env.actorId},
        ${catalogueSourcePartKey(args.source, args.sourceId, 0)}, 0, 0, 0, 0, 0,
        ${args.chunks}, 0, ${args.filename}, NULL, NULL, ${poolRows})
      ON CONFLICT (id) DO UPDATE SET source_etag = excluded.source_etag,
        status = excluded.status, requested_by = excluded.requested_by, object_key = excluded.object_key,
        processed_rows = 0, inserted_rows = 0, failed_rows = 0, updated_rows = 0, duplicate_rows = 0,
        total_chunks = excluded.total_chunks, completed_chunks = 0, cursor = excluded.cursor,
        error = NULL, finished_at = NULL, pool_rows = excluded.pool_rows
      WHERE chess_puzzle_load.status <> 'adding'
    `);
    const active = await ctx.tx.query(
      sql<{
        source_etag: string;
      }>`SELECT source_etag FROM chess_puzzle_load WHERE id = ${id}`
    );
    if (active[0]?.source_etag !== args.uploadId) {
      throw new MutationError(
        'PUZZLE_IMPORT_RUNNING',
        'This environment is already adding puzzles.'
      );
    }
    await new Outbox(ctx).send({
      id: `puzzle-import:${args.uploadId}:0`,
      message: CatalogueLoadRequested({ uploadId: args.uploadId, part: 0 }),
    });
  },
});

/** Stop the load `uploadId` while it is adding; what it added stays. */
export const stopCatalogueLoad = defineMutation({
  name: 'stopPuzzleImport',
  pendingUx: 'pending',
  requiresOnline: true,
  args: z.object({ uploadId: catalogueSourceIdSchema }),
  async run(ctx, args) {
    await requireInMutation(ctx, PERMISSION.puzzlesManage);
    await ctx.tx.run(sql`
      UPDATE chess_puzzle_load SET status = 'stopped', finished_at = ${ctx.env.now().toISOString()}
      WHERE source_etag = ${args.uploadId} AND status = 'adding'
    `);
  },
});

export const CATALOGUE_LOAD_MUTATIONS = [
  startCatalogueLoad,
  stopCatalogueLoad,
] as const;
