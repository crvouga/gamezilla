import { isPostgresDisconnectError } from '@libs/db-server-ts/migrate-transient-errors';
import { puzzleCatalogueChannels } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import {
  ChessPuzzleLoadFileSeeder,
  type PuzzleIngestSummary,
} from './chess-puzzle-load-file-seeder';

export type PuzzleCatalogPorts = {
  readonly loadFileStore: ObjectStore;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly pubsub: PubSub | null;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
};

const RETRY_DELAYS_MS = [1000, 3000, 5000];

export class InitializePuzzleCatalog {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: PuzzleCatalogPorts
  ) {}

  async run(): Promise<PuzzleIngestSummary | null> {
    const summary = await this.#loadWithRetry();
    if (summary !== null && summary.rowsInserted > 0) {
      await notifyChannels({
        sql: this.db,
        pubsub: this.ports.pubsub,
        topics: puzzleCatalogueChannels(),
        tables: ['chess_puzzles'],
        now: this.ports.clock.now,
        label: 'initialize-puzzle-catalog',
      });
    }
    return summary;
  }

  async #loadWithRetry(): Promise<PuzzleIngestSummary | null> {
    const { sleep, logger } = this.ports;
    for (const delayMs of RETRY_DELAYS_MS) {
      try {
        return await this.#loadOnce();
      } catch (error: unknown) {
        if (sleep === undefined || !isPostgresDisconnectError(error))
          throw error;
        logger.warn(
          'Postgres connection lost; retrying catalog initialization',
          {
            delayMs,
          }
        );
        await sleep(delayMs);
      }
    }
    return this.#loadOnce();
  }

  async #loadOnce(): Promise<PuzzleIngestSummary | null> {
    const [activeOrDeletedPuzzle] = await this.db.query(sql<{ id: string }>`
      SELECT id FROM chess_puzzles LIMIT 1
    `);
    if (activeOrDeletedPuzzle !== undefined) return null;

    const summary = await new ChessPuzzleLoadFileSeeder({
      loadFileStore: this.ports.loadFileStore,
      now: this.ports.clock.now,
    }).ingest({ sqlClient: this.db, logger: this.ports.logger });
    if (summary.validRows === 0) {
      throw new Error(
        'The initial chess puzzle catalog contains no valid puzzles'
      );
    }
    return summary;
  }
}
