import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { decideLimitForActor } from './decide-for-actor';
import { LIMIT } from './permission-catalog';

export type UnfinishedGames = {
  readonly multiplayer: number;
  readonly gameSessions: number;
};

export function decideUnfinishedGames(
  limitDecision: Decision,
  gameSessions: number
): Decision {
  if (!limitDecision.allowed || gameSessions < 1) return limitDecision;
  return {
    allowed: false,
    reason: 'restricted',
    unlockRef: `${LIMIT.unfinishedMultiplayerGames}#restricted`,
    policyVersion: limitDecision.policyVersion,
  };
}

export type UnfinishedGamesOffer =
  | 'seek an opponent'
  | 'return to their matched game'
  | 'return to the game session';

export function unfinishedGamesOffer(decision: Decision): UnfinishedGamesOffer {
  if (decision.allowed) return 'seek an opponent';
  return decision.reason === 'restricted'
    ? 'return to the game session'
    : 'return to their matched game';
}

export async function requireUnfinishedGamesInMutation(
  ctx: { readonly tx: MutationDb; readonly env: MutationEnv },
  held: UnfinishedGames
): Promise<void> {
  const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
  const decision = decideUnfinishedGames(
    await decideLimitForActor(ctx.tx, {
      identity: ctx.env,
      limit: LIMIT.unfinishedMultiplayerGames,
      used: held.multiplayer,
      nowMs,
      clientAtMs: Math.min(ctx.env.now().getTime(), nowMs),
    }),
    held.gameSessions
  );
  if (decision.allowed) return;
  throw new MutationError(
    decision.reason ?? 'limit_reached',
    `Limit reached: ${LIMIT.unfinishedMultiplayerGames}`,
    { decision }
  );
}
