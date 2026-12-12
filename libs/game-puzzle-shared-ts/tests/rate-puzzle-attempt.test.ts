import { describe, expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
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
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { SOLO_PILE_GAME } from './solver-only-game';

const OWNER = 'user_1';
const LINE = 'e2e4 e7e5';
const SEEDED_AT = '2024-01-01T00:00:00.000Z';

async function seedCatalogue(
  db: SqlClient,
  puzzleId: string,
  rating: number,
  ratingDeviation = 80
): Promise<void> {
  await db.run(sql`
    INSERT INTO chess_puzzles (
      id, fen, moves, rating, rating_deviation, popularity, nb_plays,
      themes, opening_tags, position_key, created_at, updated_at
    ) VALUES (
      ${puzzleId}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${LINE},
      ${rating}, ${ratingDeviation}, ${0}, ${0}, ${'[]'}, ${'[]'},
      ${puzzleId}, ${SEEDED_AT}, ${SEEDED_AT}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}

function presentCatalogueBigints(row: Record<string, unknown>): void {
  const rating = row['rating'];
  const deviation = row['rating_deviation'];
  if (typeof rating === 'number') row['rating'] = BigInt(rating);
  if (typeof deviation === 'number')
    row['rating_deviation'] = BigInt(deviation);
}

function withBigintCatalogue(db: SqlClient): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (query) => db.prepare(query),
    run: (query) => db.run(query),
    transaction: (fn, mode) => db.transaction(fn, mode),
    query: async (query) => {
      const rows = await db.query(query);
      if (!query.sql.includes('FROM chess_puzzles')) return rows;
      for (const row of rows) presentCatalogueBigints(row);
      return rows;
    },
  };
}

async function seedPlayerMoves(db: SqlClient, puzzleId: string): Promise<void> {
  const moves = chessPuzzlePlayerMoves(LINE);
  for (let index = 0; index < moves.length; index += 1) {
    const uci = moves[index];
    if (uci === undefined) continue;
    await db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        ${`${OWNER}|${puzzleId}|moved|${String(index)}`}, ${OWNER},
        ${puzzleId}, ${0}, ${'moved'}, ${index * 2 + 1}, ${uci},
        ${SEEDED_AT}, ${index + 1}, ${SEEDED_AT}, ${SEEDED_AT}
      )
      ON CONFLICT (id) DO NOTHING
    `);
  }
}

function env(atMs: number): MutationEnv {
  return {
    actorId: OWNER,
    deviceId: 'device_1',
    accountId: OWNER,
    isAnon: false,
    now: () => new Date(atMs),
    createId: () => 'unused',
  };
}

async function openDb(): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables(uniqueTables([...BILLING_TABLES, ...PUZZLE_TABLES]))
  );
  return db;
}

type Attempt = {
  readonly attemptKey: string;
  readonly puzzleId: string;
  readonly puzzleRating: number;
  readonly outcome: 'solved' | 'failed' | 'abandoned';
  readonly scorePermille: number;
  readonly atMs: number;
};

async function rate(
  db: SqlClient,
  attempt: Attempt,
  options?: {
    readonly moves?: boolean;
    readonly turnGames?: MutationEnv['turnGames'];
  }
): Promise<void> {
  await seedCatalogue(db, attempt.puzzleId, attempt.puzzleRating);
  if (attempt.outcome === 'solved' && options?.moves !== false)
    await seedPlayerMoves(db, attempt.puzzleId);
  const args = {
    attemptKey: attempt.attemptKey,
    solveIdx: 3,
    ownerId: OWNER,
    puzzleId: attempt.puzzleId,
    puzzleRating: attempt.puzzleRating,
    puzzleRatingDeviation: 80,
    outcome: attempt.outcome,
    scorePermille: attempt.scorePermille,
  };
  const parsed =
    await ratePuzzleAttemptMutation.args['~standard'].validate(args);
  if (parsed.issues !== undefined) {
    throw new Error(`invalid args: ${JSON.stringify(parsed.issues)}`);
  }
  await ratePuzzleAttemptMutation.run(
    {
      tx: db,
      env: {
        ...env(attempt.atMs),
        ...(options?.turnGames ? { turnGames: options.turnGames } : {}),
      },
    },
    parsed.value
  );
}

function readProfile(db: SqlClient) {
  return db.query(sql<{
    readonly rating: number;
    readonly rating_deviation: number;
    readonly volatility_micros: number;
  }>`
    SELECT rating, rating_deviation, volatility_micros
    FROM chess_puzzle_profiles
    WHERE owner_id = ${OWNER}
  `);
}

function readEvents(db: SqlClient) {
  return db.query(sql<{
    readonly puzzle_id: string;
    readonly outcome: string;
    readonly rating_before: number;
    readonly rating_after: number;
  }>`
    SELECT puzzle_id, outcome, rating_before, rating_after
    FROM chess_puzzle_rating_events
    WHERE owner_id = ${OWNER}
    ORDER BY at ASC, puzzle_id ASC
  `);
}

const SOLVED_P1: Attempt = {
  attemptKey: 'first-p1',
  puzzleId: 'p1',
  puzzleRating: 1500,
  outcome: 'solved',
  scorePermille: PUZZLE_SCORE_PERMILLE.win,
  atMs: 1_700_000_000_000,
};

describe('§8 ratePuzzleAttempt', () => {
  test('the first attempt seeds the profile from the 1500 default', async () => {
    const db = await openDb();
    await rate(db, SOLVED_P1);

    const expected = applyPuzzleAttemptRating({
      player: DEFAULT_PUZZLE_RATING_STATE,
      puzzleRating: SOLVED_P1.puzzleRating,
      puzzleRatingDeviation: 80,
      scorePermille: PUZZLE_SCORE_PERMILLE.win,
    });
    expect(await readProfile(db)).toEqual([
      {
        rating: expected.rating,
        rating_deviation: expected.ratingDeviation,
        volatility_micros: expected.volatilityMicros,
      },
    ]);
    const events = await readEvents(db);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      puzzle_id: 'p1',
      outcome: 'solved',
      rating_before: DEFAULT_PUZZLE_RATING_STATE.rating,
      rating_after: expected.rating,
    });
  });

  test('a duplicated replay of the same attempt changes nothing', async () => {
    const db = await openDb();
    await rate(db, SOLVED_P1);
    const afterFirst = await readProfile(db);
    await rate(db, SOLVED_P1);
    await rate(db, { ...SOLVED_P1, atMs: SOLVED_P1.atMs + 60_000 });

    expect(await readProfile(db)).toEqual(afterFirst);
    expect(await readEvents(db)).toHaveLength(1);
  });
});

describe('§8 ratePuzzleAttempt repeats', () => {
  test('a second attempt on the same puzzle never re-rates it', async () => {
    const db = await openDb();
    await rate(db, SOLVED_P1);
    const afterFirst = await readProfile(db);
    await rate(db, {
      ...SOLVED_P1,
      attemptKey: 'second-p1',
      outcome: 'failed',
      scorePermille: PUZZLE_SCORE_PERMILLE.loss,
      atMs: SOLVED_P1.atMs + 86_400_000,
    });

    expect(await readProfile(db)).toEqual(afterFirst);
    const events = await readEvents(db);
    expect(events).toHaveLength(1);
    expect(events[0]?.outcome).toBe('solved');
  });

  test('two devices finishing one attempt differently count the first to arrive, once', async () => {
    for (const [first, second] of [
      ['solved', 'failed'],
      ['failed', 'solved'],
    ] as const) {
      const db = await openDb();
      const score = (outcome: 'solved' | 'failed') =>
        outcome === 'solved'
          ? PUZZLE_SCORE_PERMILLE.win
          : PUZZLE_SCORE_PERMILLE.loss;
      await rate(db, {
        ...SOLVED_P1,
        attemptKey: 'phone-p1',
        outcome: first,
        scorePermille: score(first),
      });
      await rate(db, {
        ...SOLVED_P1,
        attemptKey: 'laptop-p1',
        outcome: second,
        scorePermille: score(second),
        atMs: SOLVED_P1.atMs + 1000,
      });
      const events = await readEvents(db);
      expect(events).toHaveLength(1);
      expect(events[0]?.outcome).toBe(first);
    }
  });
});

describe('§8 ratePuzzleAttempt batches', () => {
  test('a batch replayed out of order still rates each puzzle exactly once', async () => {
    const forward = await openDb();
    const shuffled = await openDb();
    const batch: readonly Attempt[] = [
      SOLVED_P1,
      {
        attemptKey: 'first-p2',
        puzzleId: 'p2',
        puzzleRating: 1600,
        outcome: 'failed',
        scorePermille: PUZZLE_SCORE_PERMILLE.loss,
        atMs: SOLVED_P1.atMs + 1000,
      },
      {
        attemptKey: 'first-p3',
        puzzleId: 'p3',
        puzzleRating: 1400,
        outcome: 'solved',
        scorePermille: PUZZLE_SCORE_PERMILLE.win,
        atMs: SOLVED_P1.atMs + 2000,
      },
    ];
    for (const attempt of batch) await rate(forward, attempt);
    for (const attempt of [...batch].reverse()) await rate(shuffled, attempt);
    for (const attempt of batch) await rate(shuffled, attempt);

    expect(await readEvents(forward)).toHaveLength(3);
    expect(await readEvents(shuffled)).toHaveLength(3);
    for (const db of [forward, shuffled]) {
      const puzzleIds = (await readEvents(db)).map((row) => row.puzzle_id);
      expect(new Set(puzzleIds).size).toBe(3);
    }
  });

  test('a rating for someone else is rejected', async () => {
    const db = await openDb();
    await expect(
      ratePuzzleAttemptMutation.run(
        {
          tx: db,
          env: { ...env(SOLVED_P1.atMs), actorId: 'someone_else' },
        },
        {
          attemptKey: 'first-p1',
          solveIdx: 3,
          ownerId: OWNER,
          puzzleId: 'p1',
          puzzleRating: 1500,
          puzzleRatingDeviation: 80,
          outcome: 'solved',
          scorePermille: PUZZLE_SCORE_PERMILLE.win,
        }
      )
    ).rejects.toThrow(/only update your own/);
  });
});

describe('§8 ratePuzzleAttempt contradictions', () => {
  test('a contradictory result cannot award credit its outcome excludes', async () => {
    // regression: puzzle-inconsistent-result-score
    const db = await openDb();
    try {
      for (const result of [
        { outcome: 'failed', scorePermille: 1000 },
        { outcome: 'solved', scorePermille: 0 },
        { outcome: 'abandoned', scorePermille: 500 },
      ] as const) {
        await expect(
          ratePuzzleAttemptMutation.run(
            { tx: db, env: env(SOLVED_P1.atMs) },
            {
              attemptKey: 'first-p1',
              solveIdx: 3,
              ownerId: OWNER,
              puzzleId: 'p1',
              puzzleRating: 1500,
              puzzleRatingDeviation: 80,
              ...result,
            }
          )
        ).rejects.toThrow('A puzzle attempt scores');
      }
      expect(await readEvents(db)).toEqual([]);
      expect(
        await db.query(
          sql<{ id: string }>`SELECT id FROM chess_puzzle_interactions`
        )
      ).toEqual([]);
    } finally {
      await db.disconnect();
    }
  });
});

describe('catalogue rating, not the client claim', () => {
  test('a solved attempt that claims a higher puzzleRating is stored at the catalogue rating', async () => {
    const db = await openDb();
    const catalogueRating = 1200;
    const catalogueRd = 90;
    await seedCatalogue(db, SOLVED_P1.puzzleId, catalogueRating, catalogueRd);
    await rate(db, { ...SOLVED_P1, puzzleRating: 4000 });

    const expected = applyPuzzleAttemptRating({
      player: DEFAULT_PUZZLE_RATING_STATE,
      puzzleRating: catalogueRating,
      puzzleRatingDeviation: catalogueRd,
      scorePermille: PUZZLE_SCORE_PERMILLE.win,
    });
    const claimed = applyPuzzleAttemptRating({
      player: DEFAULT_PUZZLE_RATING_STATE,
      puzzleRating: 4000,
      puzzleRatingDeviation: 80,
      scorePermille: PUZZLE_SCORE_PERMILLE.win,
    });
    expect(expected.rating).not.toBe(claimed.rating);
    expect(await readProfile(db)).toEqual([
      {
        rating: expected.rating,
        rating_deviation: expected.ratingDeviation,
        volatility_micros: expected.volatilityMicros,
      },
    ]);
    const stored = await db.query(sql<{
      readonly puzzle_rating: number;
    }>`
      SELECT puzzle_rating FROM chess_puzzle_rating_events
      WHERE owner_id = ${OWNER}
    `);
    expect(stored).toEqual([{ puzzle_rating: catalogueRating }]);
    const outcome = await db.query(sql<{
      readonly puzzle_rating: number;
    }>`
      SELECT puzzle_rating FROM chess_puzzle_interactions
      WHERE owner_id = ${OWNER} AND kind = ${'solved'}
    `);
    expect(outcome).toEqual([{ puzzle_rating: catalogueRating }]);
  });
});

describe('catalogue line, not a claimed line', () => {
  test('a solved attempt with no matching player line is rejected', async () => {
    const db = await openDb();
    await expect(rate(db, SOLVED_P1, { moves: false })).rejects.toMatchObject({
      code: 'CHESS_PUZZLE_LINE_MISMATCH',
    });
    await db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        ${`${OWNER}|p1|moved|wrong`}, ${OWNER}, ${'p1'}, ${0}, ${'moved'},
        ${1}, ${'a2a3'}, ${SEEDED_AT}, ${1}, ${SEEDED_AT}, ${SEEDED_AT}
      )
    `);
    await expect(
      rate(db, { ...SOLVED_P1, attemptKey: 'wrong-line' }, { moves: false })
    ).rejects.toMatchObject({ code: 'CHESS_PUZZLE_LINE_MISMATCH' });
    expect(await readEvents(db)).toEqual([]);
  });

  test('a missing catalogue row is rejected', async () => {
    const db = await openDb();
    const args = {
      attemptKey: SOLVED_P1.attemptKey,
      solveIdx: 3,
      ownerId: OWNER,
      puzzleId: SOLVED_P1.puzzleId,
      puzzleRating: SOLVED_P1.puzzleRating,
      puzzleRatingDeviation: 80,
      outcome: SOLVED_P1.outcome,
      scorePermille: SOLVED_P1.scorePermille,
    };
    await expect(
      ratePuzzleAttemptMutation.run({ tx: db, env: env(SOLVED_P1.atMs) }, args)
    ).rejects.toMatchObject({ code: 'CHESS_PUZZLE_UNKNOWN' });
    await db.run(sql`
      INSERT INTO chess_puzzles (
        id, fen, moves, rating, rating_deviation, position_key,
        created_at, updated_at, deleted_at
      ) VALUES (
        ${'gone'}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${LINE}, ${1200}, ${80},
        ${'gone'}, ${SEEDED_AT}, ${SEEDED_AT}, ${SEEDED_AT}
      )
    `);
    await expect(
      ratePuzzleAttemptMutation.run(
        { tx: db, env: env(SOLVED_P1.atMs) },
        { ...args, puzzleId: 'gone', attemptKey: 'gone-attempt' }
      )
    ).rejects.toMatchObject({ code: 'CHESS_PUZZLE_UNKNOWN' });
    expect(await readEvents(db)).toEqual([]);
  });
});

describe('catalogue rating for an unfinished attempt', () => {
  test("a failed attempt that is the puzzle's full solution is rejected", async () => {
    const db = await openDb();
    await seedCatalogue(db, SOLVED_P1.puzzleId, 1200);
    await seedPlayerMoves(db, SOLVED_P1.puzzleId);
    await expect(
      rate(db, {
        ...SOLVED_P1,
        puzzleRating: 4000,
        outcome: 'failed',
        scorePermille: PUZZLE_SCORE_PERMILLE.loss,
      })
    ).rejects.toMatchObject({ code: 'CHESS_PUZZLE_LINE_MISMATCH' });
    expect(await readEvents(db)).toEqual([]);
  });

  test('an abandoned attempt stores the catalogue rating without the solution', async () => {
    const db = await openDb();
    await seedCatalogue(db, SOLVED_P1.puzzleId, 1200, 90);
    await rate(db, {
      ...SOLVED_P1,
      puzzleRating: 4000,
      outcome: 'abandoned',
      scorePermille: PUZZLE_SCORE_PERMILLE.loss,
    });
    const stored = await db.query(sql<{
      readonly puzzle_rating: number;
      readonly outcome: string;
    }>`
      SELECT puzzle_rating, outcome FROM chess_puzzle_rating_events
      WHERE owner_id = ${OWNER}
    `);
    expect(stored).toEqual([{ puzzle_rating: 1200, outcome: 'abandoned' }]);
  });
});

describe('catalogue rating when the driver returns a bigint', () => {
  test('a solved attempt stores the catalogue rating when postgres returns it as a bigint', async () => {
    const db = await openDb();
    await seedCatalogue(db, SOLVED_P1.puzzleId, 1200, 90);
    await seedPlayerMoves(db, SOLVED_P1.puzzleId);
    const args = {
      attemptKey: SOLVED_P1.attemptKey,
      solveIdx: 3,
      ownerId: OWNER,
      puzzleId: SOLVED_P1.puzzleId,
      puzzleRating: 4000,
      puzzleRatingDeviation: 350,
      outcome: SOLVED_P1.outcome,
      scorePermille: SOLVED_P1.scorePermille,
    };
    await ratePuzzleAttemptMutation.run(
      { tx: withBigintCatalogue(db), env: env(SOLVED_P1.atMs) },
      args
    );
    const stored = await db.query(sql<{
      readonly puzzle_rating: number;
    }>`
      SELECT puzzle_rating FROM chess_puzzle_rating_events
      WHERE owner_id = ${OWNER}
    `);
    expect(stored).toEqual([{ puzzle_rating: 1200 }]);
  });
});

test('solver-only catalogues require every move including the first', async () => {
  const db = await openDb();
  const turnGames = createTurnGames([
    {
      rules: SOLO_PILE_GAME.rules,
      capabilities: { puzzles: SOLO_PILE_GAME.puzzles },
    },
  ]);
  const attempt = { ...SOLVED_P1, puzzleId: 'pile/solo' };
  try {
    await expect(rate(db, attempt, { turnGames })).rejects.toThrow(
      "The recorded moves are not this puzzle's solution."
    );
    await db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        'first', 'user_1', 'pile/solo', 1500, 'moved', 0, 'e2e4',
        '2024-01-01', 0, '2024-01-01', '2024-01-01'
      )
    `);
    await rate(db, attempt, { turnGames });
    expect(await readEvents(db)).toHaveLength(1);
  } finally {
    await db.disconnect();
  }
});
