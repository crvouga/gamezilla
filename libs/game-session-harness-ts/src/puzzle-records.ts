import { inPuzzleNamespace } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import { writeServerFixture } from '@libs/harness-ts/write-server-fixture';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  chooseReviewMove,
  flickReview,
  openPuzzleReviewFromLog,
  pressReviewKey,
  useReviewControl,
} from './puzzle-review-records';
import {
  leaveGamePuzzleStats,
  openPuzzleStatsPlace,
  showGamePuzzleStats,
} from './puzzle-stats-records';

export const retireCataloguePuzzle = scenarioAction({
  name: 'retireCataloguePuzzle',
  act: async (s, puzzleId: string) => {
    await writeServerFixture(s, GAME_PUZZLE_SUB.topicMap, async (db) => {
      await db.run(sql`
        UPDATE chess_puzzles
        SET deleted_at = ${new Date(s.harness.clock.now()).toISOString()}
        WHERE id = ${puzzleId}
      `);
    });
  },
});

export async function isPuzzleRetiredOnDevice(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<boolean> {
  const db = actorLocalSql(s, actorId);
  if (db === null) return false;
  const rows = await db.query(sql<{ readonly deleted_at: string | null }>`
    SELECT deleted_at FROM chess_puzzles WHERE id = ${puzzleId} LIMIT 1
  `);
  return rows[0] !== undefined && rows[0].deleted_at !== null;
}

export async function hasPlayedPuzzle(
  s: ProductHarness,
  actorId: string,
  puzzleId: string
): Promise<boolean> {
  const db = actorLocalSql(s, actorId);
  if (db === null) throw new Error(`${actorId} has no device database`);
  const rows = await db.query(sql<{ readonly n: number }>`
    SELECT COUNT(*) AS n FROM chess_puzzle_interactions
    WHERE puzzle_id = ${puzzleId} AND deleted_at IS NULL
  `);
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function readCataloguePuzzles(
  s: ProductHarness,
  namespace: string
): Promise<readonly string[]> {
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly id: string;
  }>`
    SELECT id FROM chess_puzzles WHERE deleted_at IS NULL ORDER BY id ASC
  `);
  return rows
    .map((row) => row.id)
    .filter((id) => inPuzzleNamespace(id, namespace));
}

export const PUZZLE_RECORD_ACTIONS = [
  showGamePuzzleStats,
  openPuzzleStatsPlace,
  leaveGamePuzzleStats,
  openPuzzleReviewFromLog,
  useReviewControl,
  chooseReviewMove,
  pressReviewKey,
  flickReview,
  retireCataloguePuzzle,
];
