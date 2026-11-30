import {
  CatalogueLoadRequested,
  type CatalogueSourceOffer,
  catalogueCountSql,
  catalogueLoadId,
  catalogueSources,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { readUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { defineOutboxConsumer } from '@pkgs/outbox-shared-ts/define-consumer';
import { insertOutboxEvent } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  CatalogueFileError,
  type CatalogueLoadCounts,
  loadCataloguePart,
} from './catalogue-load-batch';

type LoadJob = {
  readonly id: string;
  readonly requested_by: string;
  readonly object_key: string;
  readonly total_chunks: number;
  readonly completed_chunks: number;
};

function failure(id: string, error: string, nowIso: string) {
  return sql`UPDATE chess_puzzle_load SET status = 'failed', error = ${error},
    finished_at = ${nowIso} WHERE id = ${id}`;
}

/** One part loaded, or why the load fails on it. */
async function loadPart(
  tx: SqlTx,
  options: {
    readonly games: TurnGames;
    readonly offer: CatalogueSourceOffer | undefined;
    readonly objectStore: ObjectStore | undefined;
    readonly key: string;
  }
): Promise<
  | {
      readonly offer: CatalogueSourceOffer;
      readonly counts: CatalogueLoadCounts;
    }
  | { readonly error: string }
> {
  const { offer } = options;
  if (offer === undefined)
    return { error: 'No game loads puzzles from this file.' };
  if (options.objectStore === undefined)
    throw new Error('Loading puzzles requires object storage.');
  const csv = await readUtf8(options.objectStore, options.key);
  if (csv === null)
    return {
      error: `The saved ${offer.source.name} is incomplete. Puzzles already added remain available.`,
    };
  // Reading happens before SQL; a broken part fails without losing earlier parts.
  try {
    const counts = await loadCataloguePart(tx, {
      games: options.games,
      offer,
      csv,
    });
    return { offer, counts };
  } catch (error) {
    if (!(error instanceof CatalogueFileError)) throw error;
    return { error: error.message };
  }
}

/**
 * Loads one part of a game's saved catalogue file per message, then asks
 * for the next, until the whole file is loaded, the load is stopped or a
 * part fails. Puzzles already added stay.
 */
export function createCatalogueLoadConsumer(games: TurnGames) {
  const offers = new Map<string, CatalogueSourceOffer>(
    catalogueSources(games).map((offer) => [
      catalogueLoadId(offer.namespace),
      offer,
    ])
  );
  return defineOutboxConsumer({
    id: 'chess.import-puzzles', // @durable-name
    delivery: 'background',
    on: CatalogueLoadRequested,
    async handler(ctx, payload) {
      // Stop and each part serialize on the load's row. A stopped or superseded load cannot write again.
      const rows = await ctx.tx.query(sql<LoadJob>`
        SELECT id, requested_by, object_key, total_chunks, completed_chunks FROM chess_puzzle_load
        WHERE source_etag = ${payload.uploadId} AND status = 'adding'
          AND deleted_at IS NULL FOR UPDATE
      `);
      const job = rows[0];
      if (job === undefined || job.completed_chunks !== payload.part) return;
      const nowIso = new Date(ctx.clock.now()).toISOString();
      const result = await loadPart(ctx.tx, {
        games,
        offer: offers.get(job.id),
        objectStore: ctx.objectStore,
        key: `${job.object_key.slice(0, job.object_key.lastIndexOf('/') + 1)}${String(payload.part)}.csv`,
      });
      if ('error' in result) {
        await ctx.tx.run(failure(job.id, result.error, nowIso));
        return { notifyUserIds: [job.requested_by] };
      }
      const { offer, counts: loaded } = result;
      const counts = await ctx.tx.query(catalogueCountSql(offer.namespace));
      const poolRows = Number(counts[0]?.count ?? 0);
      const completed = payload.part + 1;
      const finished = completed === job.total_chunks;
      await ctx.tx.run(sql`UPDATE chess_puzzle_load SET
        pool_rows = ${poolRows}, processed_rows = processed_rows + ${loaded.processed}, inserted_rows = inserted_rows + ${loaded.inserted},
        updated_rows = updated_rows + ${loaded.updated}, failed_rows = failed_rows + ${loaded.rejected},
        duplicate_rows = duplicate_rows + ${loaded.duplicates}, completed_chunks = ${completed},
        status = ${finished ? 'finished' : 'adding'}, finished_at = ${finished ? nowIso : null}
        WHERE id = ${job.id}`);
      if (!finished)
        await insertOutboxEvent(ctx.tx, {
          id: `puzzle-import:${payload.uploadId}:${String(completed)}`,
          message: CatalogueLoadRequested({
            uploadId: payload.uploadId,
            part: completed,
          }),
          nowIso,
        });
      return { notifyUserIds: [job.requested_by] };
    },
  });
}
