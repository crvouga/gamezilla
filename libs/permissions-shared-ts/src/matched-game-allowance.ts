import { isGuestUser } from '@libs/auth-shared-ts/anon-user-service';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import {
  decideLimit,
  decideQuota,
  quotaWindowOf,
} from '@pkgs/permissions-shared-ts/decision';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';
import type { Subject } from '@pkgs/permissions-shared-ts/subject';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { adRewardQuota, utcDayStartMs } from './ad-reward';
import { usedSince } from './evaluate-quota';
import { unitsSince } from './ledger-time';
import type { AppLimit, AppPolicyKey } from './permission-catalog';
import { ACTION, LIMIT } from './permission-catalog';
import { MATCHED_GAMES_LEFT_SHOWN_AT } from './permission-policy';
import type { AccessIdentity, AccessReader } from './read-access';
import { readAccess } from './read-access';

export function decideMatchedGameAllowance(
  policy: PolicyVersion<AppPolicyKey, AppLimit>,
  subject: Subject,
  args: {
    readonly startedAt: readonly unknown[];
    readonly nowMs: number;
    readonly amount?: number;
    readonly bonus?: number;
  }
): Decision {
  const quota = ACTION.matchedGameStart;
  const window = quotaWindowOf(policy, subject, quota, { nowMs: args.nowMs });
  const used =
    window === undefined
      ? 0
      : unitsSince(
          args.startedAt.map((at) => ({ amount: 1, consumed_at: at })),
          window.startMs
        );
  return decideQuota(policy, subject, quota, {
    used: used - (args.bonus ?? 0),
    nowMs: args.nowMs,
    amount: args.amount ?? 1,
  });
}

export type MatchedGamesLeft = {
  readonly left: number;
  readonly unlock: Decision;
};

export function matchedGamesLeftShown(
  policy: PolicyVersion<AppPolicyKey, AppLimit>,
  subject: Subject,
  args: {
    readonly startedAt: readonly unknown[];
    readonly nowMs: number;
    readonly bonus?: number;
  }
): MatchedGamesLeft | null {
  const now = decideMatchedGameAllowance(policy, subject, {
    ...args,
    amount: 0,
  });
  const left = now.remaining;
  if (left === undefined || left === 0 || left > MATCHED_GAMES_LEFT_SHOWN_AT)
    return null;
  return {
    left,
    unlock: decideMatchedGameAllowance(policy, subject, {
      ...args,
      amount: left + 1,
    }),
  };
}

function matchedBonus(tx: AccessReader, ownerId: string, nowMs: number) {
  return usedSince(tx, {
    ownerId,
    quota: adRewardQuota(ACTION.matchedGameStart),
    startMs: utcDayStartMs(nowMs),
  });
}

async function allowanceOf(
  tx: AccessReader,
  identity: AccessIdentity,
  at: {
    readonly startedAt: readonly unknown[];
    readonly nowMs: number;
    readonly clientAtMs: number;
  }
): Promise<Decision> {
  const access = await readAccess(tx, identity, at.nowMs);
  const policy = policyAt(access.policy, at.clientAtMs);
  return decideMatchedGameAllowance(
    policy,
    resolveSubject(policy, access.facts, []),
    {
      startedAt: at.startedAt,
      nowMs: at.nowMs,
      bonus: await matchedBonus(tx, identity.actorId, at.nowMs),
    }
  );
}

export async function requireMatchedGameAllowanceInMutation(
  ctx: { readonly tx: MutationDb; readonly env: MutationEnv },
  startedAt: readonly unknown[]
): Promise<void> {
  const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
  const decision = await allowanceOf(ctx.tx, ctx.env, {
    startedAt,
    nowMs,
    clientAtMs: Math.min(ctx.env.now().getTime(), nowMs),
  });
  if (decision.allowed) return;
  throw new MutationError(
    decision.reason ?? 'quota_exhausted',
    `Quota ${ACTION.matchedGameStart} denied.`,
    { decision }
  );
}

export async function otherPersonHasMatchedGameLeft(
  tx: MutationDb,
  person: {
    readonly id: string;
    readonly startedAt: readonly unknown[];
    readonly nowMs: number;
  }
): Promise<boolean> {
  const guest = (await isGuestUser(tx, person.id)) === true;
  const identity: AccessIdentity = {
    actorId: person.id,
    accountId: guest ? null : person.id,
    isAnon: guest,
  };
  return (
    await allowanceOf(tx, identity, {
      startedAt: person.startedAt,
      nowMs: person.nowMs,
      clientAtMs: person.nowMs,
    })
  ).allowed;
}

export async function requireMatchedGameLimitsInMutation(
  ctx: { readonly tx: MutationDb; readonly env: MutationEnv },
  held: {
    readonly unfinished: number;
    readonly startedAt: readonly unknown[];
  }
): Promise<void> {
  const nowMs = (ctx.env.serverNow ?? ctx.env.now)().getTime();
  const access = await readAccess(ctx.tx, ctx.env, nowMs);
  const policy = policyAt(
    access.policy,
    Math.min(ctx.env.now().getTime(), nowMs)
  );
  const subject = resolveSubject(policy, access.facts, []);
  const limit = decideLimit(
    policy,
    subject,
    LIMIT.unfinishedMultiplayerGames,
    held.unfinished
  );
  const decision = limit.allowed
    ? decideMatchedGameAllowance(policy, subject, {
        startedAt: held.startedAt,
        bonus: await matchedBonus(ctx.tx, ctx.env.actorId, nowMs),
        nowMs,
      })
    : limit;
  if (decision.allowed) return;
  throw new MutationError(
    decision.reason ?? 'not_granted',
    limit.allowed
      ? `Quota ${ACTION.matchedGameStart} denied.`
      : `Limit reached: ${LIMIT.unfinishedMultiplayerGames}`,
    { decision }
  );
}
