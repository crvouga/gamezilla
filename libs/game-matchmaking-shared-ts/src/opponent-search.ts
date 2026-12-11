import { requireMatchedGameLimitsInMutation } from '@libs/permissions-shared-ts/matched-game-allowance';
import {
  readMutationPermissionSnapshot,
  requireInMutationSnapshot,
} from '@libs/permissions-shared-ts/mutation-permission-snapshot';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { asKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import {
  isJoinResult,
  isLeaveResult,
  readReceipt,
} from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import { SearchCommands } from '@pkgs/matchmaking-sql-shared-ts/search-commands';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  gameSides,
  requireTurnGames,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { MultiplayerGameRepository } from './game-repository';
import type { MatchChoice } from './match-choice';
import { offeredMatchChoices } from './match-choice';
import {
  type MultiplayerControlArgs,
  requireMultiplayerDeviceControl,
  requireMultiplayerSpace,
} from './multiplayer-space-access';
import { OpponentRequested } from './opponent-requested';
import { MultiplayerRatingRepository } from './rating-repository';
import { reconcileLiveGames } from './reconcile-live-games';
import {
  OPPONENT_POOL_KEY,
  OPPONENT_RATING_KEY,
  OPPONENT_SEARCH_FORMULAS,
  OPPONENT_SEARCH_SCHEMA,
  OPPONENT_TIME_CONTROL_KEY,
  opponentPool,
  opponentPoolSignature,
} from './search-config';
import { projectOpponentSearch } from './search-projection';
import { searchRating } from './synthetic-search-rating';

type SearchInput = MultiplayerControlArgs & {
  readonly requestId: string;
  readonly timeControl: string;
  readonly spaceId: string;
};

export function requireOfferedMatchChoice(
  id: string,
  rules: TurnGames
): MatchChoice {
  const control =
    offeredMatchChoices(rules).find((offered) => offered.id === id) ?? null;
  if (control === null)
    throw new MutationError(
      'CHESS_TIME_CONTROL_NOT_OFFERED',
      `${id} is not an offered time control.`
    );
  return control;
}

function alreadyLooking(): MutationError {
  return new MutationError(
    'CHESS_ALREADY_LOOKING',
    'You are already looking for an opponent.'
  );
}

async function refuseWhenAlreadyLooking(ctx: MutationCtx): Promise<void> {
  const projected = await ctx.tx.query(sql<{ id: string }>`
    SELECT id FROM chess_opponent_searches
    WHERE owner_id = ${ctx.env.actorId} AND standing = ${'waiting'} AND deleted_at IS NULL
    LIMIT 1`);
  if (projected.length > 0) throw alreadyLooking();
}

async function endRematchOffer(ctx: MutationCtx, iso: string): Promise<void> {
  await ctx.tx.run(sql`UPDATE chess_multiplayer_games SET rematch_offer_by = ${''}, rematch_votes = ${null}, updated_at = ${iso}
    WHERE id IN (SELECT game_id FROM chess_multiplayer_players WHERE owner_id = ${ctx.env.actorId} AND deleted_at IS NULL)
      AND (rematch_offer_by <> ${''} OR rematch_votes IS NOT NULL) AND deleted_at IS NULL`);
}

async function searchedRatingFor(
  ctx: MutationCtx,
  control: MatchChoice,
  rules: TurnGames
): Promise<number> {
  const rating = await new MultiplayerRatingRepository(ctx.tx).read(
    ctx.env.actorId,
    control.ratingPool
  );
  return searchRating(ctx.tx, {
    ownerId: ctx.env.actorId,
    ownRating: rating.rating,
    poolSignature: opponentPoolSignature(control.id, rules),
  });
}

function searchData(
  control: MatchChoice,
  rules: TurnGames,
  searchedRating: number
) {
  return asKeywordRecord(
    {
      [OPPONENT_POOL_KEY]: opponentPool(control.id, rules),
      [OPPONENT_RATING_KEY]: searchedRating,
      [OPPONENT_TIME_CONTROL_KEY]: control.id,
    },
    'opponent search'
  );
}

async function requireSearchLimits(
  ctx: MutationCtx,
  games: MultiplayerGameRepository
): Promise<void> {
  const [unfinished, startedAt] = await Promise.all([
    games.unfinishedCount(ctx.env.actorId),
    games.begunAt(ctx.env.actorId),
  ]);
  return requireMatchedGameLimitsInMutation(ctx, {
    unfinished,
    startedAt,
  });
}

async function queueSearch(
  ctx: MutationCtx,
  input: SearchInput,
  control: MatchChoice,
  now: () => number
): Promise<void> {
  const rules = requireTurnGames(ctx.env);
  const games = new MultiplayerGameRepository(ctx.tx);
  const searchedRating = await searchedRatingFor(ctx, control, rules);
  const result = await new SearchCommands(ctx.tx, {
    now,
    schema: OPPONENT_SEARCH_SCHEMA,
    authorizeBegin: () => requireSearchLimits(ctx, games),
  }).begin({
    ownerId: ctx.env.actorId,
    requestId: input.requestId,
    data: searchData(control, rules, searchedRating),
    formulas: OPPONENT_SEARCH_FORMULAS,
    groupSize: gameSides(rules.forControl(control.id)).length,
  });
  if (result.outcome === 'unavailable')
    throw new MutationError(
      'CHESS_UNAVAILABLE',
      'Multiplayer game is unavailable.'
    );
  if (result.outcome === 'already_waiting') throw alreadyLooking();
}

export async function beginOpponentSearch(
  ctx: MutationCtx,
  input: SearchInput
): Promise<void> {
  const permissions = await readMutationPermissionSnapshot(ctx);
  requireInMutationSnapshot(permissions, PERMISSION.matchmakingUse);
  if (await replayOpponentSearchReceipt(ctx, input.requestId, 'begin')) return;
  await refuseWhenAlreadyLooking(ctx);
  const scope = await requireMultiplayerSpace(ctx, input.spaceId, permissions);
  requireInMutationSnapshot(permissions, PERMISSION.spacesSelectGame, scope);
  await requireMultiplayerDeviceControl(ctx, input);
  const control = requireOfferedMatchChoice(
    input.timeControl,
    requireTurnGames(ctx.env)
  );
  await reconcileLiveGames(ctx, input.requestId);
  const serverNow = ctx.env.serverNow;
  if (serverNow === undefined) return;
  const now = () => serverNow().getTime();
  await queueSearch(ctx, input, control, now);
  await Promise.all([
    endRematchOffer(ctx, new Date(now()).toISOString()),
    projectOpponentSearch(ctx.tx, ctx.env.actorId, now()),
    new Outbox(ctx).send({
      id: `chess.opponent-requested:${JSON.stringify([ctx.env.actorId, input.requestId])}`,
      message: OpponentRequested({ ownerId: ctx.env.actorId }),
    }),
  ]);
}

export async function replayOpponentSearchReceipt(
  ctx: MutationCtx,
  requestId: string,
  kind: 'begin' | 'stop'
): Promise<boolean> {
  if (ctx.env.serverNow === undefined || ctx.env.rooms === undefined)
    return false;
  const input = { ownerId: ctx.env.actorId, requestId };
  if (kind === 'begin') {
    const receipt = await readReceipt(ctx.tx, input, kind, isJoinResult);
    return receipt?.outcome === 'started';
  }
  const receipt = await readReceipt(ctx.tx, input, kind, isLeaveResult);
  return receipt?.removed === true;
}
