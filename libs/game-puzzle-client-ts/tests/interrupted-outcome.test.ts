import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { PuzzleInteractionDb } from '@libs/game-puzzle-client-ts/puzzle-interaction-db';
import type { PuzzleInteractionRow } from '@libs/game-puzzle-shared-ts/interaction-entities';
import { PUZZLE_TABLES } from '@libs/game-puzzle-shared-ts/puzzle-tables';
import { chessPuzzlePlayerMoves } from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';

type Interrupt = { step: 'before' | 'inside' | 'none' };

function interruptibleMutations(
  db: ReturnType<typeof SqlClientImplMockingbirdSqlite.open>,
  interrupt: Interrupt
): { readonly client: MutationClient; readonly createId: () => string } {
  const ids = { count: 0 };
  const createId = () => `interaction-${String(++ids.count)}`;
  const env = {
    actorId: 'alice',
    deviceId: 'phone',
    accountId: 'alice',
    isAnon: false,
    now: () => new Date(1_700_000_000_000 + ids.count),
    createId,
  };
  const failBeforeRating = (name: string): boolean => {
    if (name !== 'ratePuzzleAttempt' || interrupt.step !== 'before')
      return false;
    interrupt.step = 'inside';
    return true;
  };
  const failInsideProfile = (sqlText: string): boolean => {
    if (
      interrupt.step !== 'inside' ||
      !sqlText.includes('INTO chess_puzzle_profiles')
    )
      return false;
    interrupt.step = 'none';
    return true;
  };
  const client: MutationClient = {
    query: db.query.bind(db),
    drain: () => Promise.resolve(),
    mutate: async (mutation, args) => {
      if (failBeforeRating(mutation.name))
        throw new Error('interrupted before rating');
      await db.transaction((tx) =>
        mutation.run(
          {
            env,
            tx: {
              query: tx.query.bind(tx),
              run: async (query) => {
                if (failInsideProfile(query.sql))
                  throw new Error('interrupted while writing profile');
                return tx.run(query);
              },
            },
          },
          args
        )
      );
      return { ok: true, mutationId: createId() };
    },
  };
  return { client, createId };
}

function attemptRows(
  db: ReturnType<typeof SqlClientImplMockingbirdSqlite.open>
) {
  return db.query(sql<PuzzleInteractionRow>`
    SELECT puzzle_id AS puzzleId, puzzle_rating AS puzzleRating,
      kind, solve_idx AS solveIdx, uci, correct, at
    FROM chess_puzzle_interactions ORDER BY at ASC, id ASC
  `);
}

async function openInterruptedAttempt() {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables(uniqueTables([...BILLING_TABLES, ...PUZZLE_TABLES]))
  );
  return db;
}

const LINE = 'e2e4 e7e5';

async function seedInterruptedPuzzle(
  db: ReturnType<typeof SqlClientImplMockingbirdSqlite.open>
): Promise<void> {
  const seededAt = '2024-01-01T00:00:00.000Z';
  await db.run(sql`
    INSERT INTO chess_puzzles (
      id, fen, moves, rating, rating_deviation, position_key,
      created_at, updated_at
    ) VALUES (
      ${'puzzle-one'}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${LINE},
      ${1500}, ${80}, ${'puzzle-one'}, ${seededAt}, ${seededAt}
    )
  `);
}

function solvedAttempt() {
  return {
    attemptKey: 'puzzle-one|1700000000000',
    ownerId: 'alice',
    puzzleId: 'puzzle-one',
    puzzleRating: 1500,
    puzzleRatingDeviation: 80,
    solveIdx: 3,
    terminalKind: 'solved' as const,
    scorePermille: 1000 as const,
  };
}

async function recordOpeningMove(
  recorder: PuzzleInteractionDb,
  attempt: ReturnType<typeof solvedAttempt>
): Promise<void> {
  await recorder.appendRow({ ...attempt, kind: 'started' });
  const [playerMove] = chessPuzzlePlayerMoves(LINE);
  if (playerMove === undefined) throw new Error('the line has no player move');
  await recorder.appendRow({
    ...attempt,
    kind: 'moved',
    uci: playerMove,
    correct: true,
    solveIdx: 1,
  });
}

async function storedIds(
  db: ReturnType<typeof SqlClientImplMockingbirdSqlite.open>,
  table: 'chess_puzzle_rating_events' | 'chess_puzzle_profiles'
) {
  if (table === 'chess_puzzle_rating_events') {
    return db.query(
      sql<{ id: string }>`SELECT id FROM chess_puzzle_rating_events`
    );
  }
  return db.query(sql<{ id: string }>`SELECT id FROM chess_puzzle_profiles`);
}

test('a failed result write leaves no half-finished attempt and retry counts once', async () => {
  // regression: puzzle-outcome-recorded-rating-lost
  // regression: puzzle-result-queued-without-rating
  const db = await openInterruptedAttempt();
  const interrupt: Interrupt = { step: 'before' };
  const { client, createId } = interruptibleMutations(db, interrupt);
  const recorder = new PuzzleInteractionDb(client, createId);
  const attempt = solvedAttempt();
  try {
    await seedInterruptedPuzzle(db);
    await recordOpeningMove(recorder, attempt);
    const rows = () => attemptRows(db);
    await expect(recorder.finalizeRatedAttempt(attempt)).rejects.toThrow(
      'interrupted before rating'
    );
    expect((await rows()).map((row) => row.kind)).toEqual(['started', 'moved']);
    await expect(recorder.finalizeRatedAttempt(attempt)).rejects.toThrow(
      'interrupted while writing profile'
    );
    expect((await rows()).map((row) => row.kind)).toEqual(['started', 'moved']);
    expect(await storedIds(db, 'chess_puzzle_rating_events')).toEqual([]);
    expect(await storedIds(db, 'chess_puzzle_profiles')).toEqual([]);
    await recorder.finalizeRatedAttempt(attempt);
    await recorder.finalizeRatedAttempt(attempt);
    expect((await rows()).map((row) => row.kind)).toEqual([
      'started',
      'moved',
      'solved',
    ]);
    expect(
      await db.query(sql<{
        readonly outcome: string;
        readonly score_permille: number;
      }>`
      SELECT outcome, score_permille FROM chess_puzzle_rating_events
    `)
    ).toEqual([{ outcome: 'solved', score_permille: 1000 }]);
  } finally {
    await db.disconnect();
  }
});

test('the final move and result from the same render are stored in play order', async () => {
  const db = await openInterruptedAttempt();
  const { client, createId } = interruptibleMutations(db, { step: 'none' });
  const moves = new PuzzleInteractionDb(client, createId);
  const results = new PuzzleInteractionDb(client, createId);
  const attempt = solvedAttempt();
  try {
    await seedInterruptedPuzzle(db);
    await moves.appendRow({ ...attempt, kind: 'started' });
    await Promise.all([
      results.finalizeRatedAttempt(attempt),
      moves.appendRow({
        ...attempt,
        kind: 'moved',
        uci: 'e7e5',
        correct: true,
        solveIdx: 1,
      }),
    ]);
    expect((await attemptRows(db)).map((row) => row.kind)).toEqual([
      'started',
      'moved',
      'solved',
    ]);
    expect(await storedIds(db, 'chess_puzzle_rating_events')).toHaveLength(1);
  } finally {
    await db.disconnect();
  }
});

test('replaying an accepted move after closing cannot duplicate the live write', async () => {
  const db = await openInterruptedAttempt();
  const { client, createId } = interruptibleMutations(db, { step: 'none' });
  const recorder = new PuzzleInteractionDb(client, createId);
  const attempt = solvedAttempt();
  const move = { solveIdx: 1, uci: 'e7e5' };
  try {
    await seedInterruptedPuzzle(db);
    await recorder.appendRow({ ...attempt, kind: 'started' });
    await recorder.appendRow(
      { ...attempt, kind: 'moved', correct: true, ...move },
      attempt.attemptKey
    );
    const recovery = { ...attempt, missingMoves: [move] };
    await recorder.finalizeRatedAttempt(recovery);
    await recorder.finalizeRatedAttempt(recovery);
    expect((await attemptRows(db)).map((row) => row.kind)).toEqual([
      'started',
      'moved',
      'solved',
    ]);
    expect(await storedIds(db, 'chess_puzzle_rating_events')).toHaveLength(1);
  } finally {
    await db.disconnect();
  }
});
