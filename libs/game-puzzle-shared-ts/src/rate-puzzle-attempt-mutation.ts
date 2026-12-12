import { requireChargedInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { ACTION } from '@libs/permissions-shared-ts/permission-catalog';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { PUZZLE_POOL_RATING_CEILING } from './feed-config';
import { PUZZLE_INTERACTION_KIND } from './interaction-entities';
import { nextPuzzleInteractionActivity } from './puzzle-interaction-activity';
import { puzzleNamespaceOf, puzzleOwnerKey } from './puzzle-namespace';
import { puzzleGamesOf } from './puzzle-sessions';
import { ratedStartKeyPrefix } from './rated-start-key';
import type { PuzzleRatingState } from './rating';
import {
  applyPuzzleAttemptRating,
  isPuzzleScorePermille,
  readPuzzleRatingState,
} from './rating';
import { puzzleRatingEventId } from './rating-event';
import { actionsSolvePuzzle, solverActions } from './solved-line';
import { lineActions } from './step';

const ratePuzzleAttemptArgs = z.object({
  attemptKey: z.string().min(1),
  solveIdx: z.number().int().nonnegative(),
  ownerId: z.string().min(1),
  puzzleId: z.string().min(1),
  puzzleRating: z.number().int().nonnegative().max(PUZZLE_POOL_RATING_CEILING),
  puzzleRatingDeviation: z
    .number()
    .int()
    .nonnegative()
    .max(PUZZLE_POOL_RATING_CEILING),
  outcome: z.enum([
    PUZZLE_INTERACTION_KIND.solved,
    PUZZLE_INTERACTION_KIND.failed,
    PUZZLE_INTERACTION_KIND.abandoned,
  ]),
  scorePermille: z.number().int().min(0).max(1000),
  followedLine: z.string().max(4096).optional(),
});

type RatePuzzleAttemptArgs = z.infer<typeof ratePuzzleAttemptArgs>;

type ProfileSqlRow = {
  readonly rating: number | null;
  readonly rating_deviation: number | null;
  readonly volatility_micros: number | null;
};

type ProfileKey = { readonly id: string; readonly ownerId: string };

type CatalogueSqlRow = {
  readonly fen: unknown;
  readonly rating: unknown;
  readonly rating_deviation: unknown;
  readonly moves: unknown;
};

type CatalogueLine = {
  readonly rating: number;
  readonly ratingDeviation: number;
  readonly playerMoves: readonly string[];
  readonly solves: (actions: readonly string[]) => boolean;
  readonly solverActions: (line: string) => readonly string[];
};

type RecordedMoveRow = {
  readonly kind: string | null;
  readonly uci: string | null;
};

export function chessPuzzlePlayerMoves(moves: string): readonly string[] {
  const tokens = lineActions(moves);
  const player: string[] = [];
  for (let index = 1; index < tokens.length; index += 2) {
    const token = tokens[index];
    if (token !== undefined) player.push(token);
  }
  return player;
}

function wholeNumber(value: unknown): number | null {
  if (typeof value === 'bigint') {
    if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(value);
  }
  if (typeof value === 'string' && /^(?:0|[1-9]\d*)$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

async function readCatalogue(
  tx: MutationDb,
  puzzleId: string,
  env: MutationEnv
): Promise<CatalogueLine> {
  const rows = await tx.query(sql<CatalogueSqlRow>`
    SELECT fen, rating, rating_deviation, moves
    FROM chess_puzzles
    WHERE id = ${puzzleId}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const row = rows[0];
  const rating = wholeNumber(row?.rating);
  const ratingDeviation = wholeNumber(row?.rating_deviation);
  const moves = typeof row?.moves === 'string' ? row.moves : null;
  if (
    row === undefined ||
    moves === null ||
    rating === null ||
    ratingDeviation === null
  ) {
    throw new MutationError(
      'CHESS_PUZZLE_UNKNOWN',
      'That puzzle is not in the catalogue.'
    );
  }
  return {
    rating,
    ratingDeviation,
    ...catalogueLine(env, puzzleId, {
      fen: typeof row.fen === 'string' ? row.fen : '',
      moves,
    }),
  };
}

function catalogueLine(
  env: MutationEnv,
  puzzleId: string,
  row: { readonly fen: string; readonly moves: string }
): Pick<CatalogueLine, 'playerMoves' | 'solves' | 'solverActions'> {
  const namespace = puzzleNamespaceOf(puzzleId);
  const registered = env.turnGames?.games.find(
    (entry) => entry.capabilities.puzzles?.namespace === namespace
  );
  const playerMoves =
    registered?.capabilities.puzzles?.lineMode === 'solver-only'
      ? lineActions(row.moves)
      : chessPuzzlePlayerMoves(row.moves);
  const found =
    env.turnGames === undefined ? null : puzzleGamesOf(env.turnGames)(row.fen);
  const game = found === 'unoffered' ? null : found;
  return {
    playerMoves,
    solves: (actions) =>
      sameMoves(actions, playerMoves) ||
      (game !== null &&
        actionsSolvePuzzle({
          game,
          position: row.fen,
          line: lineActions(row.moves),
          actions,
        })),
    solverActions: (line) =>
      game === null ? [] : solverActions(game, lineActions(line)),
  };
}

async function recordedPlayerMoves(
  tx: MutationDb,
  ownerId: string,
  puzzleId: string
): Promise<readonly string[]> {
  const rows = await tx.query(sql<RecordedMoveRow>`
    SELECT kind, uci
    FROM chess_puzzle_interactions
    WHERE owner_id = ${ownerId}
      AND puzzle_id = ${puzzleId}
      AND deleted_at IS NULL
    ORDER BY activity_order ASC, id ASC
  `);
  let playStart = -1;
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index]?.kind === PUZZLE_INTERACTION_KIND.started)
      playStart = index;
  }
  const play = playStart < 0 ? rows : rows.slice(playStart + 1);
  const moves: string[] = [];
  for (const row of play) {
    if (row.kind !== PUZZLE_INTERACTION_KIND.moved) continue;
    if (row.uci === null || row.uci.length === 0) continue;
    moves.push(row.uci);
  }
  return moves;
}

function sameMoves(
  recorded: readonly string[],
  expected: readonly string[]
): boolean {
  if (recorded.length !== expected.length) return false;
  for (let index = 0; index < recorded.length; index += 1) {
    if (recorded[index] !== expected[index]) return false;
  }
  return true;
}

function assertAttemptLine(
  args: Pick<RatePuzzleAttemptArgs, 'outcome' | 'followedLine'>,
  recorded: readonly string[],
  catalogue: CatalogueLine
): void {
  if (args.outcome === PUZZLE_INTERACTION_KIND.abandoned) return;
  const solved = args.outcome === PUZZLE_INTERACTION_KIND.solved;
  const accepted = solved
    ? catalogue.solves(recorded) ||
      (args.followedLine !== undefined &&
        catalogue.solves(catalogue.solverActions(args.followedLine)))
    : !catalogue.solves(recorded);
  if (!accepted) {
    throw new MutationError(
      'CHESS_PUZZLE_LINE_MISMATCH',
      solved
        ? "The recorded moves are not this puzzle's solution."
        : "A failed attempt cannot be the puzzle's full solution."
    );
  }
}

async function readProfile(
  tx: MutationDb,
  profile: ProfileKey
): Promise<{ exists: boolean; state: PuzzleRatingState }> {
  const rows = await tx.query(sql<ProfileSqlRow>`
    SELECT rating, rating_deviation, volatility_micros
    FROM chess_puzzle_profiles
    WHERE id = ${profile.id}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const row = rows[0];
  return {
    exists: row !== undefined,
    state: readPuzzleRatingState({
      rating: row?.rating,
      ratingDeviation: row?.rating_deviation,
      volatilityMicros: row?.volatility_micros,
    }),
  };
}

async function alreadyRated(tx: MutationDb, eventId: string): Promise<boolean> {
  const rows = await tx.query(sql<{ readonly id: string }>`
    SELECT id
    FROM chess_puzzle_rating_events
    WHERE id = ${eventId}
    LIMIT 1
  `);
  return rows.length > 0;
}

async function recordOutcome(
  tx: MutationDb,
  args: RatePuzzleAttemptArgs,
  puzzleRating: number,
  at: string
): Promise<void> {
  const id = `${args.ownerId}|${args.attemptKey}`;
  const rows = await tx.query(sql<{ puzzle_id: string; kind: string }>`
    SELECT puzzle_id, kind FROM chess_puzzle_interactions WHERE id = ${id}
  `);
  if (rows[0] !== undefined) {
    if (rows[0].puzzle_id !== args.puzzleId || rows[0].kind !== args.outcome)
      throw new MutationError(
        'CHESS_ATTEMPT_ALREADY_FINISHED',
        'The attempt already has its first result.'
      );
    return;
  }
  await tx.run(sql`
    INSERT INTO chess_puzzle_interactions (
      id, owner_id, puzzle_id, puzzle_rating, kind, solve_idx, at, activity_order
    ) VALUES (
      ${id}, ${args.ownerId}, ${args.puzzleId}, ${puzzleRating},
      ${args.outcome}, ${args.solveIdx}, ${at}, ${await nextPuzzleInteractionActivity(tx, args.ownerId)}
    ) ON CONFLICT (id) DO NOTHING
  `);
}

async function insertRatingEvent(
  tx: MutationDb,
  args: RatePuzzleAttemptArgs,
  puzzleRating: number,
  change: { before: PuzzleRatingState; after: PuzzleRatingState; at: string }
): Promise<void> {
  await tx.run(sql`
    INSERT INTO chess_puzzle_rating_events (
      id, owner_id, puzzle_id, puzzle_rating, outcome, score_permille,
      rating_before, rating_after, rating_deviation_before,
      rating_deviation_after, volatility_micros_after, at
    )
    VALUES (
      ${puzzleRatingEventId(args.ownerId, args.puzzleId)},
      ${args.ownerId}, ${args.puzzleId}, ${puzzleRating},
      ${args.outcome}, ${args.scorePermille},
      ${change.before.rating}, ${change.after.rating},
      ${change.before.ratingDeviation}, ${change.after.ratingDeviation},
      ${change.after.volatilityMicros}, ${change.at}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}

async function writeProfile(
  tx: MutationDb,
  profile: ProfileKey,
  next: {
    state: PuzzleRatingState;
    before: PuzzleRatingState;
    at: string;
    exists: boolean;
  }
): Promise<void> {
  if (next.exists) {
    const written = await tx.query(sql<{ readonly id: string }>`
      UPDATE chess_puzzle_profiles
      SET rating = ${next.state.rating},
          rating_deviation = ${next.state.ratingDeviation},
          volatility_micros = ${next.state.volatilityMicros},
          last_interaction_at = ${next.at}
      WHERE id = ${profile.id}
        AND deleted_at IS NULL
        AND rating = ${next.before.rating}
        AND rating_deviation = ${next.before.ratingDeviation}
        AND volatility_micros = ${next.before.volatilityMicros}
      RETURNING id
    `);
    if (written.length !== 1) {
      throw new Error('Puzzle rating changed while this result was recorded.');
    }
    return;
  }
  await tx.run(sql`
    INSERT INTO chess_puzzle_profiles (
      id, owner_id, rating, rating_deviation, volatility_micros,
      last_interaction_at
    )
    VALUES (
      ${profile.id}, ${profile.ownerId}, ${next.state.rating},
      ${next.state.ratingDeviation}, ${next.state.volatilityMicros},
      ${next.at}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}

function isPuzzleAttemptScoreValid(
  args: Pick<RatePuzzleAttemptArgs, 'outcome' | 'scorePermille'>
): boolean {
  if (!isPuzzleScorePermille(args.scorePermille)) return false;
  if (args.outcome === 'solved') return args.scorePermille !== 0;
  if (args.outcome === 'failed') return args.scorePermille !== 1000;
  return args.scorePermille === 0;
}

async function applyNewRating(
  tx: MutationDb,
  args: RatePuzzleAttemptArgs,
  catalogue: CatalogueLine,
  at: string
): Promise<void> {
  const key: ProfileKey = {
    id: puzzleOwnerKey(puzzleNamespaceOf(args.puzzleId), args.ownerId),
    ownerId: args.ownerId,
  };
  const profile = await readProfile(tx, key);
  const after = applyPuzzleAttemptRating({
    player: profile.state,
    puzzleRating: catalogue.rating,
    puzzleRatingDeviation: catalogue.ratingDeviation,
    scorePermille: args.scorePermille,
  });
  await insertRatingEvent(tx, args, catalogue.rating, {
    before: profile.state,
    after,
    at,
  });
  await writeProfile(tx, key, {
    state: after,
    before: profile.state,
    at,
    exists: profile.exists,
  });
}

export const ratePuzzleAttemptMutation = defineMutation({
  name: 'ratePuzzleAttempt',
  args: ratePuzzleAttemptArgs,
  async run({ tx, env }, args) {
    if (args.ownerId !== env.actorId) {
      throw new MutationError(
        'CHESS_WRITE_DENIED',
        'You can only update your own puzzle activity.'
      );
    }
    if (!isPuzzleAttemptScoreValid(args)) {
      throw new MutationError(
        'CHESS_RATING_SCORE_INVALID',
        'A puzzle attempt scores 0, 500 or 1000 permille.'
      );
    }
    const catalogue = await readCatalogue(tx, args.puzzleId, env);
    const eventId = puzzleRatingEventId(args.ownerId, args.puzzleId);
    const rated = await alreadyRated(tx, eventId);
    if (!rated) {
      assertAttemptLine(
        args,
        await recordedPlayerMoves(tx, args.ownerId, args.puzzleId),
        catalogue
      );
      await requireChargedInMutation(
        { tx, env },
        {
          quota: ACTION.puzzleRatedSolve,
          keyPrefix: ratedStartKeyPrefix(args.puzzleId),
        }
      );
    }
    const at = env.now().toISOString();
    await recordOutcome(tx, args, catalogue.rating, at);
    if (!rated) await applyNewRating(tx, args, catalogue, at);
  },
});
