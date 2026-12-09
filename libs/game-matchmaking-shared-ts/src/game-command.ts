import { requireInMutationSnapshot } from '@libs/permissions-shared-ts/mutation-permission-snapshot';
import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { lockOwners } from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  requireTurnGames,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';
import { MultiplayerGameRepository } from './game-repository';
import type { MultiplayerGame } from './game-state';
import { runLiveMatchCommand } from './live-match-command';
import { isMatchIntentKind, type MatchDecision } from './match-intent';
import { settleMultiplayerClock } from './multiplayer-clock';
import { multiplayerPeople } from './multiplayer-roster';
import { readMultiplayerSetups } from './multiplayer-setup';
import { requireMultiplayerParticipantGame } from './multiplayer-space-access';

export const gameCommandArgs = z.object({
  spaceId: z.string().min(1),
  gameId: z.string().min(1),
  requestId: z.string().min(1),
});

export type GameCommandArgs = z.infer<typeof gameCommandArgs>;
export type GameCommandInput = GameCommandArgs &
  (
    | { readonly kind: 'move'; readonly revision: number; readonly uci: string }
    | {
        readonly kind:
          | 'setup'
          | 'abort'
          | 'resign'
          | 'offer-draw'
          | 'accept-draw'
          | 'decline-draw'
          | 'settle';
      }
  );

async function liveIntent(
  ctx: MutationCtx,
  args: GameCommandInput,
  game: MultiplayerGame
): Promise<MatchDecision & { readonly actorId: string }> {
  const actorId = ctx.env.actorId;
  if (args.kind === 'move')
    return {
      kind: 'move',
      actorId,
      revision: args.revision,
      uci: args.uci,
      setups:
        game.setup_ready === null
          ? null
          : await readMultiplayerSetups(ctx.tx, game.id),
    };
  const kind = args.kind === 'settle' ? 'sync' : args.kind;
  if (!isMatchIntentKind(kind))
    throw new Error('this command has no live decision');
  return { actorId, kind };
}

export type GameDecision = (
  game: MultiplayerGame,
  actorId: string,
  nowMs: number,
  tx: SqlTx
) => MultiplayerGame | Promise<MultiplayerGame>;

function commandKind(args: GameCommandInput): string {
  return args.kind === 'settle' ? 'sync' : args.kind;
}

function isLiveCommand(
  stored: MultiplayerGame,
  rules: TurnGames,
  kind: string
): boolean {
  return (
    rules.simulation(rules.forPosition(stored.fen).id) !== undefined &&
    isMatchIntentKind(kind)
  );
}

function requireGameNotPaused(stored: MultiplayerGame): void {
  if (stored.outcome === 'ongoing' && stored.paused_at_ms !== null)
    throw new MutationError(
      'CHESS_PLAY_UNAVAILABLE',
      'Multiplayer game is temporarily unavailable.'
    );
}

async function decideCommand(
  ctx: MutationCtx,
  args: GameCommandInput,
  stored: MultiplayerGame,
  deciding: {
    readonly nowMs: number;
    readonly rules: TurnGames;
    readonly decide: GameDecision;
  }
): Promise<MultiplayerGame> {
  const { nowMs, rules, decide } = deciding;
  if (!isLiveCommand(stored, rules, commandKind(args))) {
    const game = settleMultiplayerClock(stored, nowMs, rules);
    return decide(game, ctx.env.actorId, nowMs, ctx.tx);
  }
  const rooms = ctx.env.rooms;
  if (rooms === undefined)
    throw new Error('live matches require the injected room service');
  return runLiveMatchCommand(
    rooms,
    stored,
    await liveIntent(ctx, args, stored),
    args.requestId
  );
}

export async function runGameCommand(
  ctx: MutationCtx,
  args: GameCommandInput,
  decide: GameDecision,
  permission: AppGrantKey = PERMISSION.gameMultiplayerPlay
): Promise<void> {
  const serverNow = ctx.env.serverNow;
  const repository = new MultiplayerGameRepository(ctx.tx);
  if (serverNow === undefined) {
    const { permissions } = await requireMultiplayerParticipantGame(ctx, args);
    requireInMutationSnapshot(permissions, permission);
    return;
  }
  const [{ permissions, game: stored }, receipt] = await Promise.all([
    requireMultiplayerParticipantGame(ctx, args),
    repository.readReceipt(ctx.env.actorId, args.requestId),
  ]);
  requireInMutationSnapshot(permissions, permission);
  if (receipt !== undefined) {
    if (receipt.game_id !== args.gameId || receipt.kind !== args.kind)
      throw new MutationError(
        'CHESS_REQUEST_REUSED',
        'That request belongs to another multiplayer command.'
      );
    return;
  }
  if (args.kind === 'settle' && stored.outcome !== 'ongoing') return;
  const nowMs = serverNow().getTime();
  await lockOwners(
    ctx.tx,
    multiplayerPeople(stored),
    new Date(nowMs).toISOString()
  );
  requireGameNotPaused(stored);
  const rules = requireTurnGames(ctx.env);
  const decided = await decideCommand(ctx, args, stored, {
    nowMs,
    rules,
    decide,
  });
  await Promise.all([
    repository.save(stored, decided, nowMs, {
      server: true,
      publish: ctx.env,
    }),
    repository.remember(
      ctx.env.actorId,
      args.requestId,
      args.gameId,
      args.kind
    ),
  ]);
}
