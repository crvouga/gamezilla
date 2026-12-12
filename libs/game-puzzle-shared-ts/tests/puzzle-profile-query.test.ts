import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { chessPuzzleProfile } from '@libs/game-puzzle-shared-ts/profile-query';
import { PUZZLE_TABLES } from '@libs/game-puzzle-shared-ts/puzzle-tables';
import {
  chessPuzzlePlayerMoves,
  ratePuzzleAttemptMutation,
} from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import {
  applyPuzzleAttemptRating,
  DEFAULT_PUZZLE_RATING_STATE,
  PUZZLE_SCORE_PERMILLE,
} from '@libs/game-puzzle-shared-ts/rating';
import { PUZZLE_QUERIES } from '@libs/game-puzzle-shared-ts/sub';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { rowQuery } from './query-rows';

const OWNER = 'user_1';
const AT = new Date(1_700_000_000_000);
const PUZZLE_RATING = 1500;
const PUZZLE_RD = 80;

const env = {
  actorId: OWNER,
  deviceId: 'device_1',
  accountId: OWNER,
  isAnon: false,
  now: () => AT,
  createId: () => 'unused',
};

async function seedSolvedProfile(db: SqlClient): Promise<void> {
  const line = 'e2e4 e7e5';
  const seededAt = '2024-01-01T00:00:00.000Z';
  await db.run(sql`
    INSERT INTO chess_puzzles (
      id, fen, moves, rating, rating_deviation, position_key,
      created_at, updated_at
    ) VALUES (
      ${'p1'}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${line},
      ${PUZZLE_RATING}, ${PUZZLE_RD}, ${'p1'}, ${seededAt}, ${seededAt}
    )
  `);
  const playerMoves = chessPuzzlePlayerMoves(line);
  for (let index = 0; index < playerMoves.length; index += 1) {
    const uci = playerMoves[index];
    if (uci === undefined) continue;
    await db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        ${`${OWNER}|p1|moved|${String(index)}`}, ${OWNER}, ${'p1'},
        ${PUZZLE_RATING}, ${'moved'}, ${index * 2 + 1}, ${uci},
        ${seededAt}, ${index + 1}, ${seededAt}, ${seededAt}
      )
    `);
  }
}

async function solvedProfileArgs() {
  const parsed = await ratePuzzleAttemptMutation.args['~standard'].validate({
    attemptKey: 'first-p1',
    solveIdx: 3,
    ownerId: OWNER,
    puzzleId: 'p1',
    puzzleRating: PUZZLE_RATING,
    puzzleRatingDeviation: PUZZLE_RD,
    outcome: 'solved',
    scorePermille: PUZZLE_SCORE_PERMILLE.win,
  });
  if (parsed.issues !== undefined) throw new Error('invalid rating args');
  return parsed.value;
}

// regression: puzzle-profile-volatility-sync
test('the synced puzzle profile carries rating, deviation and volatility', async () => {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables(uniqueTables([...BILLING_TABLES, ...PUZZLE_TABLES]))
  );
  await seedSolvedProfile(db);
  await ratePuzzleAttemptMutation.run(
    { tx: db, env },
    await solvedProfileArgs()
  );

  const query = chessPuzzleProfile;
  expect(PUZZLE_QUERIES).toContain(query);
  expect(query.name).toBe('chessPuzzleProfile');
  const tables = await query.run(
    { db: { query: (q) => db.query(rowQuery(q)) }, env },
    {}
  );
  const expected = applyPuzzleAttemptRating({
    player: DEFAULT_PUZZLE_RATING_STATE,
    puzzleRating: PUZZLE_RATING,
    puzzleRatingDeviation: PUZZLE_RD,
    scorePermille: PUZZLE_SCORE_PERMILLE.win,
  });
  expect(tables['chess_puzzle_profiles']).toEqual([
    expect.objectContaining({
      owner_id: OWNER,
      rating: expected.rating,
      rating_deviation: expected.ratingDeviation,
      volatility_micros: expected.volatilityMicros,
    }),
  ]);
});
