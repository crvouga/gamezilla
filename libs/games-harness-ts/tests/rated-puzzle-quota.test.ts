import { describe, expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { PUZZLE_TABLES } from '@libs/game-puzzle-shared-ts/puzzle-tables';
import {
  chessPuzzlePlayerMoves,
  ratePuzzleAttemptMutation,
} from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import { ratedStartKey } from '@libs/game-puzzle-shared-ts/rated-start-key';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { PERMISSIONS_MUTATIONS } from '@libs/permissions-shared-ts/mutations';
import { CASE_NOW_MS, DMN_INPUT } from '@libs/permissions-shared-ts/people';
import { ACTION } from '@libs/permissions-shared-ts/permission-catalog';
import type { ServerCase } from '@libs/permissions-shared-ts/server';
import { replayOperation } from '@libs/permissions-shared-ts/server';
import {
  mutationEnvFor,
  openConformanceDb,
  seedAccess,
} from '@libs/permissions-shared-ts/world';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

const [consumeQuota] = PERMISSIONS_MUTATIONS;
const GUEST_LIMIT = 20;
const DAY_MS = 86_400_000;
const TABLES = [...BILLING_TABLES, ...PUZZLE_TABLES];

async function openGuestServer(): Promise<ServerCase> {
  const input = { [DMN_INPUT.who]: 'guest' };
  const db = await openConformanceDb(TABLES);
  await seedAccess(db, { input, nowMs: CASE_NOW_MS });
  return {
    db,
    env: mutationEnvFor('guest', CASE_NOW_MS),
    input,
    nowMs: CASE_NOW_MS,
    guard: authorizeAppMutation,
  };
}

function at(c: ServerCase, nowMs: number): ServerCase {
  return {
    ...c,
    nowMs,
    env: {
      ...c.env,
      now: () => new Date(nowMs),
      serverNow: () => new Date(nowMs),
    },
  };
}

function signedIn(
  c: ServerCase,
  identity: Pick<MutationEnv, 'actorId' | 'accountId' | 'isAnon'>
): ServerCase {
  return {
    ...c,
    env: {
      ...c.env,
      actorId: identity.actorId,
      accountId: identity.accountId,
      isAnon: identity.isAnon,
    },
  };
}

function upgradedInPlace(c: ServerCase): ServerCase {
  return signedIn(c, {
    actorId: c.env.actorId,
    accountId: c.env.actorId,
    isAnon: false,
  });
}

function startRated(c: ServerCase, puzzleId: string): Promise<void> {
  return replayOperation(consumeQuota, () => ({
    id: `ledger-${puzzleId}-${String(c.nowMs)}`,
    quota: ACTION.puzzleRatedSolve,
    idempotencyKey: ratedStartKey(puzzleId, c.nowMs),
  }))(c);
}

const SOLVED_LINE = 'e2e4 e7e5';
const SEEDED_AT = '2024-01-01T00:00:00.000Z';

async function seedSolvedPuzzle(
  c: ServerCase,
  puzzleId: string
): Promise<void> {
  await c.db.run(sql`
    INSERT INTO chess_puzzles (
      id, fen, moves, rating, rating_deviation, position_key,
      created_at, updated_at
    ) VALUES (
      ${puzzleId}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${SOLVED_LINE},
      ${1500}, ${80}, ${puzzleId}, ${SEEDED_AT}, ${SEEDED_AT}
    )
    ON CONFLICT (id) DO NOTHING
  `);
  const moves = chessPuzzlePlayerMoves(SOLVED_LINE);
  for (let index = 0; index < moves.length; index += 1) {
    const uci = moves[index];
    if (uci === undefined) continue;
    await c.db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        ${`${c.env.actorId}|${puzzleId}|moved|${String(index)}`},
        ${c.env.actorId}, ${puzzleId}, ${1500}, ${'moved'},
        ${index * 2 + 1}, ${uci}, ${SEEDED_AT}, ${index + 1},
        ${SEEDED_AT}, ${SEEDED_AT}
      )
      ON CONFLICT (id) DO NOTHING
    `);
  }
}

function rateSolved(c: ServerCase, puzzleId: string): Promise<void> {
  return seedSolvedPuzzle(c, puzzleId).then(() =>
    replayOperation(ratePuzzleAttemptMutation, () => ({
      attemptKey: `attempt-${puzzleId}`,
      solveIdx: 3,
      ownerId: c.env.actorId,
      puzzleId,
      puzzleRating: 1500,
      puzzleRatingDeviation: 80,
      outcome: 'solved',
      scorePermille: 1000,
    }))(c)
  );
}

async function refusalCode(run: Promise<void>): Promise<string | null> {
  try {
    await run;
    return null;
  } catch (error) {
    if (error instanceof MutationError) return error.code;
    throw error;
  }
}

async function ratedResults(c: ServerCase, puzzleId: string): Promise<number> {
  const rows = await c.db.query(sql<{ readonly id: string }>`
    SELECT id FROM chess_puzzle_rating_events
    WHERE owner_id = ${c.env.actorId} AND puzzle_id = ${puzzleId}
  `);
  return rows.length;
}

async function guestWhoPlayed(count: number): Promise<ServerCase> {
  const c = await openGuestServer();
  for (let i = 1; i <= count; i += 1) {
    await startRated(c, `puzzle-${String(i)}`);
    await rateSolved(c, `puzzle-${String(i)}`);
  }
  return c;
}

async function withServer(
  open: Promise<ServerCase>,
  body: (c: ServerCase) => Promise<void>
): Promise<void> {
  const c = await open;
  try {
    await body(c);
  } finally {
    await c.db.disconnect();
  }
}

const OVER = `puzzle-${String(GUEST_LIMIT + 1)}`;

async function upgradedAtLimitKeepsBoardAndNext(): Promise<void> {
  await withServer(guestWhoPlayed(GUEST_LIMIT - 1), async (guest) => {
    const onBoard = `puzzle-${String(GUEST_LIMIT)}`;
    await startRated(guest, onBoard);
    const account = upgradedInPlace(guest);
    expect(await refusalCode(rateSolved(account, onBoard))).toBeNull();
    expect(await refusalCode(startRated(account, OVER))).toBeNull();
    expect(await refusalCode(rateSolved(account, OVER))).toBeNull();
    expect(await ratedResults(account, onBoard)).toBe(1);
    expect(await ratedResults(account, OVER)).toBe(1);
  });
}

describe('rated puzzle results and the daily puzzle limit', () => {
  test('a guest past the daily limit gets no rated result for a puzzle the quota never allowed', async () => {
    // regression: rated-puzzle-quota-bypass
    await withServer(guestWhoPlayed(GUEST_LIMIT), async (c) => {
      for (let i = 1; i <= GUEST_LIMIT; i += 1) {
        expect(await ratedResults(c, `puzzle-${String(i)}`)).toBe(1);
      }
      expect(await refusalCode(startRated(c, OVER))).toBe('quota_exhausted');
      expect(await refusalCode(rateSolved(c, OVER))).toBe('quota_exhausted');
      expect(await ratedResults(c, OVER)).toBe(0);
    });
  });

  test('a guest under the limit who never started the puzzle gets no rated result', async () => {
    await withServer(guestWhoPlayed(0), async (c) => {
      expect(await refusalCode(rateSolved(c, 'unstarted'))).toBe(
        'quota_not_charged'
      );
      expect(await ratedResults(c, 'unstarted')).toBe(0);
    });
  });

  test('the puzzle on the board at the limit still finishes, and a replay records it once', async () => {
    await withServer(guestWhoPlayed(GUEST_LIMIT - 1), async (c) => {
      const last = `puzzle-${String(GUEST_LIMIT)}`;
      await startRated(c, last);
      expect(await refusalCode(rateSolved(c, last))).toBeNull();
      expect(await refusalCode(rateSolved(c, last))).toBeNull();
      expect(await ratedResults(c, last)).toBe(1);
    });
  });

  test('a puzzle started before midnight finishes after the next day is used up', async () => {
    await withServer(openGuestServer(), async (yesterday) => {
      await startRated(yesterday, 'late-night');
      const today = at(yesterday, CASE_NOW_MS + DAY_MS);
      for (let i = 1; i <= GUEST_LIMIT; i += 1) {
        await startRated(today, `today-${String(i)}`);
      }
      expect(await refusalCode(rateSolved(today, 'late-night'))).toBeNull();
      expect(await ratedResults(today, 'late-night')).toBe(1);
    });
  });

  test('a guest at the limit who signs in with a new Google identity has the puzzle on the board and the next one rated', () =>
    upgradedAtLimitKeepsBoardAndNext());

  test('a guest who signs in to an existing account mid-puzzle has that puzzle rated for the account', async () => {
    await withServer(guestWhoPlayed(GUEST_LIMIT - 1), async (guest) => {
      const onBoard = `puzzle-${String(GUEST_LIMIT)}`;
      await startRated(guest, onBoard);
      const account = signedIn(
        guest,
        mutationEnvFor('free account', guest.nowMs)
      );
      expect(await refusalCode(rateSolved(account, onBoard))).toBeNull();
      expect(await ratedResults(account, onBoard)).toBe(1);
    });
  });
});
