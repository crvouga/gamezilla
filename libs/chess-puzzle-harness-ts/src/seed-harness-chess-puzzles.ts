import { join } from 'node:path';
import { ChessPuzzleLoadFileSeeder } from '@libs/chess-puzzle-server-ts/chess-puzzle-load-file-seeder';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createNodeFsObjectStore } from '@pkgs/object-store-node-fs-server-ts/impl-node-fs';
import { wallNodeFs } from '@pkgs/object-store-node-fs-server-ts/wall-node-fs';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';

const LOAD_FILE_KEY = 'chess-puzzles.harness.csv';

export const HARNESS_CHESS_FEED_POOL_KEY = 'chess-puzzles-pool.harness.csv';

const HARNESS_CHESS_SEED_NOW_MS = 1_700_000_000_000;

export async function seedHarnessChessPuzzles(args: {
  readonly sqlClient: SqlClient;
  readonly loadFileKey?: string;
}): Promise<void> {
  const fixturesDir = join(import.meta.dirname, '../fixtures');
  const loadFileKey = args.loadFileKey ?? LOAD_FILE_KEY;
  const ids = createHarnessIds(
    loadFileKey === LOAD_FILE_KEY
      ? 'harness-chess-puzzle-seed'
      : `harness-chess-puzzle-seed:${loadFileKey}`
  );
  const seeder = new ChessPuzzleLoadFileSeeder({
    loadFileStore: createNodeFsObjectStore({
      rootDir: fixturesDir,
      fs: wallNodeFs(),
      layout: 'tree',
    }),
    loadFileKey,
    createId: ids.createId,
    now: () => HARNESS_CHESS_SEED_NOW_MS,
  });
  await seeder.seed({
    sqlClient: args.sqlClient,
    logger: createLogger({
      name: 'harness:seed-chess-puzzles',
      level: 'silent',
      now: () => HARNESS_CHESS_SEED_NOW_MS,
    }),
  });
}
