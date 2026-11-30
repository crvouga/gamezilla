import { seedChessPuzzlesForHarness } from '@libs/chess-puzzle-harness-ts/chess-harness-seed';
import {
  HARNESS_CHESS_FEED_POOL_KEY,
  seedHarnessChessPuzzles,
} from '@libs/chess-puzzle-harness-ts/seed-harness-chess-puzzles';
import { CHESS_HARNESS_GAME } from '@libs/chess-root-harness-ts/chess-harness-game';
import { CHESS_HARNESS_SLICE } from '@libs/chess-root-harness-ts/chess-harness-slice';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import type { OpenHarnessOptions } from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { openHarness as openSystemHarness } from '@libs/harness-ts/open-harness';

const CHESS_SYSTEM = gameSystem('chess', [CHESS_HARNESS_GAME]);

const CHESS_SPEC_SYSTEM = gameSystem('chess', [CHESS_HARNESS_GAME], {
  slices: [
    {
      ...CHESS_HARNESS_SLICE,
      seedServer: async (sqlClient) => {
        await seedChessPuzzlesForHarness(sqlClient);
        await seedHarnessChessPuzzles({
          sqlClient,
          loadFileKey: HARNESS_CHESS_FEED_POOL_KEY,
        });
      },
    },
  ],
});

export function openHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openSystemHarness(CHESS_SYSTEM, options);
}

export function openSpecHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openGameHarness(CHESS_SPEC_SYSTEM, options);
}
