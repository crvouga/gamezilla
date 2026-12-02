import {
  type PlatformPackSet,
  SeedPlatformPacks,
} from '@libs/game-puzzle-server-ts/seed-platform-packs';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { GAME_PUZZLE_PACKS } from '@libs/games-shared-ts/game-puzzle-packs';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export function platformPackSets(): readonly PlatformPackSet[] {
  return GAME_PUZZLE_PACKS.map(({ gameId, packs }) => {
    const game = GAME_DEFINITIONS.find((entry) => entry.id === gameId);
    const rulesVersion =
      game !== undefined && 'puzzleContent' in game
        ? game.puzzleContent?.rulesVersion
        : undefined;
    assert.ok(
      rulesVersion !== undefined,
      'seed:puzzle-packs: a game with packs registers puzzle content',
      { gameId }
    );
    return { gameId, rulesVersion, packs };
  });
}

export async function seedPlatformPacks(args: {
  readonly sqlClient: SqlClient;
  readonly logger: Logger;
  readonly clock: Clock;
}): Promise<void> {
  const summaries = await new SeedPlatformPacks(args.sqlClient, {
    clock: args.clock,
    logger: args.logger,
    pubsub: null,
  }).run(platformPackSets());
  args.logger.info('platform puzzle packs seeded', { summaries });
}
