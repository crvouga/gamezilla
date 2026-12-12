import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { chessPuzzlePlayerMoves } from '@libs/game-puzzle-shared-ts/rate-puzzle-attempt-mutation';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  RATE_PUZZLE_ATTEMPT,
  ratedPuzzleStartKey,
} from '@libs/game-session-harness-ts/puzzle-fixtures';
import { puzzleNamespaceOfGame } from '@libs/game-session-harness-ts/puzzle-pool';
import { dailyPuzzleLimitApplicationLayer } from '@libs/permissions-harness-ts/application';
import { dailyPuzzleLimitClientLayer } from '@libs/permissions-harness-ts/client-layers';
import { PERMISSIONS_MUTATIONS } from '@libs/permissions-shared-ts/mutations';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import { identityFor, personOf } from '@libs/permissions-shared-ts/people';
import { ACTION } from '@libs/permissions-shared-ts/permission-catalog';
import { startedEntries } from '@libs/permissions-shared-ts/puzzle-ledger';
import { DAILY_PUZZLE_LIMIT_REASONS } from '@libs/permissions-shared-ts/reasons';
import {
  allOperations,
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { dailyPuzzleLimitServerLayer } from '@libs/permissions-shared-ts/server-layers';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { turnGamesHeldTo } from '../conformance-world';

const [consumeQuota] = PERMISSIONS_MUTATIONS;

const GAMES = turnGamesHeldTo('specs/games/daily-puzzle-limit.dmn');

function otherGame(game: TurnHarnessGame): TurnHarnessGame {
  const index = GAMES.indexOf(game);
  const other = GAMES[(index + 1) % GAMES.length];
  if (other === undefined || other === game)
    throw new Error('The daily puzzle limit needs two games offering puzzles');
  return other;
}

async function insertStartsOf(
  db: SqlClient,
  game: TurnHarnessGame,
  input: CaseInput,
  nowMs: number
): Promise<void> {
  const ownerId = identityFor(personOf(input)).actorId;
  const namespace = puzzleNamespaceOfGame(game);
  for (const [index, entry] of startedEntries(input, nowMs).entries()) {
    const key = ratedPuzzleStartKey(
      `${namespace}started-${String(index)}`,
      Date.parse(entry.consumed_at)
    );
    await db.run(sql`
      INSERT INTO permissions_quota_ledger (
        id, owner_id, quota, idempotency_key, amount, consumed_at,
        policy_version, created_at, updated_at, deleted_at
      ) VALUES (
        ${`started-${String(index)}`}, ${ownerId}, ${ACTION.puzzleRatedSolve},
        ${key}, ${entry.amount}, ${entry.consumed_at}, ${'seeded'},
        ${entry.consumed_at}, ${entry.consumed_at}, ${null}
      )
    `);
  }
}

const SOLVED_LINE = 'e2e4 e7e5';

async function seedSolvedPuzzle(
  db: SqlClient,
  ownerId: string,
  puzzleId: string
): Promise<void> {
  const at = '2024-01-01T00:00:00.000Z';
  await db.run(sql`
    INSERT INTO chess_puzzles (
      id, fen, moves, rating, rating_deviation, position_key,
      created_at, updated_at
    ) VALUES (
      ${puzzleId}, ${'8/8/8/8/8/8/8/8 w - - 0 1'}, ${SOLVED_LINE},
      ${1500}, ${80}, ${puzzleId}, ${at}, ${at}
    )
    ON CONFLICT (id) DO NOTHING
  `);
  const moves = chessPuzzlePlayerMoves(SOLVED_LINE);
  for (let index = 0; index < moves.length; index += 1) {
    const uci = moves[index];
    if (uci === undefined) continue;
    await db.run(sql`
      INSERT INTO chess_puzzle_interactions (
        id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, uci,
        at, activity_order, created_at, updated_at
      ) VALUES (
        ${`${ownerId}|${puzzleId}|moved|${String(index)}`}, ${ownerId},
        ${puzzleId}, ${1500}, ${'moved'}, ${index * 2 + 1}, ${uci},
        ${at}, ${index + 1}, ${at}, ${at}
      )
      ON CONFLICT (id) DO NOTHING
    `);
  }
}

function ratedResultServerLayer(game: TurnHarnessGame): DecisionLayer {
  const attempted = `${puzzleNamespaceOfGame(game)}attempted-puzzle`;
  const start = replayOperation(consumeQuota, (c) => ({
    id: 'attempted-start',
    quota: ACTION.puzzleRatedSolve,
    idempotencyKey: ratedPuzzleStartKey(attempted, c.nowMs),
  }));
  const result = replayOperation(RATE_PUZZLE_ATTEMPT, (c) => ({
    attemptKey: 'attempted-start',
    solveIdx: 3,
    ownerId: c.env.actorId,
    puzzleId: attempted,
    puzzleRating: 1500,
    puzzleRatingDeviation: 80,
    outcome: 'solved',
    scorePermille: 1000,
  }));
  const earlier = otherGame(game);
  return serverEnforcementLayer({
    tables: [...BILLING_TABLES, ...GAME_PUZZLE_SUB.tables],
    reasons: DAILY_PUZZLE_LIMIT_REASONS,
    seed: async (c) => {
      await insertStartsOf(c.db, earlier, c.input, c.nowMs);
      await seedSolvedPuzzle(c.db, c.env.actorId, attempted);
    },
    operationFor: () => allOperations([start, result]),
  });
}

bindDecisions({
  spec: 'daily-puzzle-limit',
  layers: {
    'application decision': dailyPuzzleLimitApplicationLayer(),
    'server enforcement': dailyPuzzleLimitServerLayer({
      tables: BILLING_TABLES,
    }),
    ...Object.fromEntries(
      GAMES.map((game) => [
        `server enforcement of the rated result in ${game.label}`,
        ratedResultServerLayer(game),
      ])
    ),
    'client gating': dailyPuzzleLimitClientLayer({ tables: BILLING_TABLES }),
  },
});
