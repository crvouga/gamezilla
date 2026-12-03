import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { MAX_BLOB_BYTES } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';

export const CATALOGUE_UPLOAD_MAX_BYTES = 256_000;
export const CATALOGUE_UPLOAD_MAX_CHUNKS = 100_000;

export const CATALOGUE_SOURCE_MAX_BYTES = MAX_BLOB_BYTES;
export const CATALOGUE_SOURCE_CONTENT_TYPE = 'text/csv';

export type CatalogueSourceOffer = {
  readonly namespace: string;
  readonly source: PuzzleCatalogueSource;
};

export function catalogueSources(
  games: TurnGames
): readonly CatalogueSourceOffer[] {
  return games.games.flatMap((game) => {
    const puzzles = game.capabilities.puzzles;
    return puzzles?.source === undefined
      ? []
      : [{ namespace: puzzles.namespace, source: puzzles.source }];
  });
}

export function catalogueLoadId(namespace: string): string {
  return namespace === '' ? 'dataset' : namespace;
}

export function catalogueSourcePrefix(key: string): string {
  return `shared/${GAME_PLATFORM_NAMESPACE}/${key}/`;
}

export function catalogueSourceFilePrefix(key: string, fileId: string): string {
  return `${catalogueSourcePrefix(key)}${fileId}/`;
}

export function catalogueSourcePartKey(
  key: string,
  fileId: string,
  part: number
): string {
  return `${catalogueSourceFilePrefix(key, fileId)}${String(part)}.csv`;
}

export function savedCatalogueSourceKey(key: string): string {
  return `${catalogueSourcePrefix(key)}source.json`;
}

export const catalogueSourceKeySchema = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const catalogueSourceIdSchema = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
export const catalogueNamespaceSchema = z
  .string()
  .regex(/^(?:[a-z0-9-]{1,40}\/)?$/);

export const savedCatalogueSourceSchema = z.object({
  id: catalogueSourceIdSchema,
  filename: z.string().min(1).max(255),
  chunks: z.number().int().min(1).max(CATALOGUE_UPLOAD_MAX_CHUNKS),
});
export type SavedCatalogueSource = z.infer<typeof savedCatalogueSourceSchema>;

export const CATALOGUE_LOAD_QUERY = 'chessPuzzleImport';

export type CatalogueLoadRow = {
  readonly id: string;
  readonly source_etag: string;
  readonly status: string;
  readonly cursor: string;
  readonly processed_rows: number;
  readonly inserted_rows: number;
  readonly updated_rows: number;
  readonly failed_rows: number;
  readonly duplicate_rows: number;
  readonly total_chunks: number;
  readonly completed_chunks: number;
  readonly pool_rows: number;
  readonly error: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly finished_at: string | null;
};

const messages = createMessageNamespace('chess-puzzle-import'); // @durable-name
export const CatalogueLoadRequested = messages(
  'requested',
  (value: unknown): value is { uploadId: string; part: number } =>
    isPlainRecord(value) &&
    typeof value['uploadId'] === 'string' &&
    typeof value['part'] === 'number' &&
    Number.isInteger(value['part']) &&
    value['part'] >= 0
);

export function catalogueCountSql(namespace: string) {
  return namespace === ''
    ? sql<{
        count: number;
      }>`SELECT count(*) AS count FROM chess_puzzles WHERE deleted_at IS NULL AND id NOT LIKE '%/%'`
    : sql<{
        count: number;
      }>`SELECT count(*) AS count FROM chess_puzzles WHERE deleted_at IS NULL AND id LIKE ${`${namespace}%`}`;
}
