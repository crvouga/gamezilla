/**
 * Loading a game's puzzle catalogue from its source file
 * (`PuzzlesCapability.source`): the file is uploaded once into shared
 * storage in bounded CSV parts, saved, then loaded part by part into this
 * environment's catalogue. One load per game; its row, storage folders,
 * messages and names keep the identities they had when chess's Lichess file
 * was the only source.
 */

import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';

/** A bounded CSV source part, staged before its load starts. */
export const CATALOGUE_UPLOAD_MAX_BYTES = 256_000;
export const CATALOGUE_UPLOAD_MAX_CHUNKS = 100_000;

/** Each game's file on the API, under administration: `<route>/<source key>`. */
export const CATALOGUE_SOURCES_ROUTE = '/admin/puzzle-management/sources';

/** A game offering a catalogue file, by its puzzle namespace. */
export type CatalogueSourceOffer = {
  readonly namespace: string;
  readonly source: PuzzleCatalogueSource;
};

/** Every registered game's catalogue file. */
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

/** The load row of the game whose puzzles are in `namespace`. */
export function catalogueLoadId(namespace: string): string {
  // The durable game's load predates namespaces and keeps its row.
  return namespace === '' ? 'dataset' : namespace;
}

/** Where one source's saved files live in shared storage. */
export function catalogueSourcePrefix(key: string): string {
  return `shared/${GAME_PLATFORM_NAMESPACE}/${key}/`;
}

/** One uploaded file's folder: its parts, `0.csv`, `1.csv`, … */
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

/** The saved file every environment loads from: published last. */
export function savedCatalogueSourceKey(key: string): string {
  return `${catalogueSourcePrefix(key)}source.json`;
}

export const catalogueSourceKeySchema = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const catalogueSourceIdSchema = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
/** `''` (the durable game) or `<id>/`. */
export const catalogueNamespaceSchema = z
  .string()
  .regex(/^(?:[a-z0-9-]{1,40}\/)?$/);

export const savedCatalogueSourceSchema = z.object({
  id: catalogueSourceIdSchema,
  filename: z.string().min(1).max(255),
  chunks: z.number().int().min(1).max(CATALOGUE_UPLOAD_MAX_CHUNKS),
});
export type SavedCatalogueSource = z.infer<typeof savedCatalogueSourceSchema>;

/** The query of every game's load (`catalogueLoadQuery`). */
export const CATALOGUE_LOAD_QUERY = 'chessPuzzleImport';

/** A load's progress, as `chess_puzzle_load` keeps it. */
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
/** The next part of the load `uploadId` (a load's own id) is due. */
export const CatalogueLoadRequested = messages(
  'requested',
  (value: unknown): value is { uploadId: string; part: number } =>
    isPlainRecord(value) &&
    typeof value['uploadId'] === 'string' &&
    typeof value['part'] === 'number' &&
    Number.isInteger(value['part']) &&
    value['part'] >= 0
);

/** The catalogue puzzles in `namespace` that solvers can be given. */
export function catalogueCountSql(namespace: string) {
  return namespace === ''
    ? sql<{
        count: number;
      }>`SELECT count(*) AS count FROM chess_puzzles WHERE deleted_at IS NULL AND id NOT LIKE '%/%'`
    : sql<{
        count: number;
      }>`SELECT count(*) AS count FROM chess_puzzles WHERE deleted_at IS NULL AND id LIKE ${`${namespace}%`}`;
}
