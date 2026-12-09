import {
  escalationLockBranch,
  goalLockBranch,
  issueBranch,
  linkedIssue,
  lockTarget,
} from './factory-branches';
import {
  activeClaim,
  type ClaimRecord,
  expiredClaimIds,
  expiryComment,
  lapsedClaims,
} from './factory-claim-records';
import { acquireClaim, updateClaim } from './factory-claims';
import type { FactoryConfig } from './factory-config';
import { type FactoryDeps, workerId, wrapUntrusted } from './factory-context';
import type {
  FactoryBranch,
  FactoryComment,
  FactoryPull,
} from './factory-github';
import { errorText } from './factory-outcome';
import { behindPulls, failingChecks } from './factory-pulls';
import { isPaused } from './factory-queue';

export type ReapReport = {
  readonly expired: readonly string[];
  readonly deleted: readonly string[];
  readonly disarmed: readonly number[];
  readonly parked: readonly number[];
};

type ReapStep = {
  readonly expired: boolean;
  readonly deleted: boolean;
  readonly parked: number | undefined;
};

async function parkInTriage(
  deps: FactoryDeps,
  target: number,
  reason: string
): Promise<void> {
  await deps.gh.removeLabel(target, deps.config.labels.ready);
  await deps.gh.removeLabel(target, deps.config.labels.claimed);
  await deps.gh.addLabels(target, [deps.config.labels.triage]);
  await deps.gh.createComment(target, reason);
}

async function maybeParkReapedTarget(
  deps: FactoryDeps,
  targetInfo: { readonly branch: string; readonly target: number },
  comments: readonly FactoryComment[],
  lapsed: readonly ClaimRecord[]
): Promise<number | undefined> {
  const isWorkTarget =
    targetInfo.branch.startsWith('factory/issue-') ||
    targetInfo.branch.startsWith('factory-lock/goal-');
  if (!isWorkTarget) return undefined;
  const uniqueExpired = new Set([
    ...expiredClaimIds(comments),
    ...lapsed.map((record) => record.claim.claim),
  ]).size;
  if (uniqueExpired < deps.config.maxExpiredClaims) return undefined;
  await parkInTriage(
    deps,
    targetInfo.target,
    `**Software factory** — this item expired ${String(uniqueExpired)} times (limit ${String(deps.config.maxExpiredClaims)}), so \`${deps.config.labels.ready}\` was removed and it is parked in \`${deps.config.labels.triage}\` for maintainer review.`
  );
  return targetInfo.target;
}

async function reapBranch(
  deps: FactoryDeps,
  entry: FactoryBranch,
  pulls: readonly FactoryPull[]
): Promise<ReapStep> {
  const target = lockTarget(entry.branch);
  if (target === undefined)
    return { expired: false, deleted: false, parked: undefined };
  const now = deps.now();
  const comments = await deps.gh.comments(target);
  if (activeClaim(comments, now, entry.branch) !== undefined)
    return { expired: false, deleted: false, parked: undefined };
  const lapsed = lapsedClaims(comments, now, entry.branch);
  for (const record of lapsed)
    await deps.gh.createComment(
      target,
      expiryComment(record.claim, 'the lease expired and the lock was freed')
    );
  const expired = lapsed.length > 0;
  if (expired && activeClaim(comments, now) === undefined)
    await deps.gh.removeLabel(target, deps.config.labels.claimed);
  const parked = expired
    ? await maybeParkReapedTarget(
        deps,
        { branch: entry.branch, target },
        comments,
        lapsed
      )
    : undefined;
  if (pulls.some((pull) => pull.headRef === entry.branch))
    return { expired, deleted: false, parked };
  const head = await deps.gh.branchHead(entry.branch);
  const graceMs = deps.config.reapGraceMinutes * 60_000;
  if (head === undefined || now.getTime() - Date.parse(head.date) <= graceMs)
    return { expired, deleted: false, parked };
  await deps.gh.deleteBranch(entry.branch);
  return { expired, deleted: true, parked };
}

function isAgentPull(config: FactoryConfig, pull: FactoryPull): boolean {
  return (
    pull.labels.includes(config.labels.agent) ||
    pull.headRef.startsWith('factory/') ||
    /^Factory-Worker:/m.test(pull.body)
  );
}

export async function disarmAutoMerge(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<readonly number[]> {
  const armed = pulls.filter(
    (pull) => pull.open && pull.autoMerge && isAgentPull(deps.config, pull)
  );
  const disarmed: number[] = [];
  for (const pull of armed) {
    try {
      await deps.gh.disableAutoMerge(pull.number);
      await deps.gh.createComment(
        pull.number,
        `**Software factory** — auto-merge was disarmed because \`${deps.config.labels.paused}\` is active. Remove \`${deps.config.labels.paused}\` and re-arm when ready to resume.`
      );
      disarmed.push(pull.number);
    } catch (error) {
      deps.log(`could not disarm #${String(pull.number)}: ${errorText(error)}`);
    }
  }
  return disarmed;
}

async function clearOrphanedClaimedLabels(
  deps: FactoryDeps,
  branches: readonly FactoryBranch[],
  openIssues: readonly {
    readonly number: number;
    readonly labels: readonly string[];
  }[]
): Promise<void> {
  const taken = new Set(branches.map((entry) => entry.branch));
  const now = deps.now();
  for (const issue of openIssues) {
    if (!issue.labels.includes(deps.config.labels.claimed)) continue;
    if (
      taken.has(issueBranch(issue.number)) ||
      taken.has(goalLockBranch(issue.number))
    )
      continue;
    if (activeClaim(await deps.gh.comments(issue.number), now) !== undefined)
      continue;
    await deps.gh.removeLabel(issue.number, deps.config.labels.claimed);
  }
}

export async function reap(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<ReapReport> {
  const expired: string[] = [];
  const deleted: string[] = [];
  const parked: number[] = [];
  const openIssues = await deps.gh.openIssues();
  const paused = isPaused(deps.config, openIssues);
  const disarmed = paused ? await disarmAutoMerge(deps, pulls) : [];
  const branches = await deps.gh.branches('factory');
  for (const entry of branches) {
    const step = await reapBranch(deps, entry, pulls);
    if (step.expired) expired.push(entry.branch);
    if (step.deleted) deleted.push(entry.branch);
    if (step.parked !== undefined && !parked.includes(step.parked))
      parked.push(step.parked);
  }
  const remaining = branches.filter((entry) => !deleted.includes(entry.branch));
  await clearOrphanedClaimedLabels(deps, remaining, openIssues);
  return { expired, deleted, disarmed, parked };
}

export async function updateBehind(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<readonly number[]> {
  const behind = behindPulls(deps.config, pulls);
  if (behind.length === 0) return [];
  if (isPaused(deps.config, await deps.gh.openIssues())) return [];
  if (await deps.gh.mergeQueueEnabled(deps.config.baseBranch)) return [];
  const updated: number[] = [];
  for (const pull of behind) {
    try {
      await deps.gh.updateBranch(pull.number);
      updated.push(pull.number);
    } catch (error) {
      deps.log(`could not update #${String(pull.number)}: ${errorText(error)}`);
    }
  }
  return updated;
}

function retireState(deps: FactoryDeps, pull: FactoryPull): string {
  const checks = failingChecks(deps.config, pull);
  return pull.mergeState === 'DIRTY'
    ? 'The branch conflicts with the base branch.'
    : `Failing required checks: ${checks.join(', ')}.`;
}

async function failureSummary(
  deps: FactoryDeps,
  pull: FactoryPull
): Promise<string> {
  const checks = failingChecks(deps.config, pull);
  const failing = pull.checks.find((check) => checks.includes(check.name));
  const log = failing === undefined ? '' : await deps.gh.failedLog(failing.url);
  const state = retireState(deps, pull);
  return [
    `**Software factory** — #${String(pull.number)} still fails after ${String(deps.config.maxRepairRounds)} repair rounds, so it is closed and its linked issue is parked in \`${deps.config.labels.triage}\` for review. ${state}`,
    '',
    '```text',
    wrapUntrusted('last failing log', log.slice(-4000)).replaceAll(
      '```',
      "'''"
    ),
    '```',
  ].join('\n');
}

export async function retire(
  deps: FactoryDeps,
  pull: FactoryPull
): Promise<boolean> {
  const held = await acquireClaim(deps.gh, {
    kind: 'repair',
    target: pull.number,
    branch: escalationLockBranch(pull.number),
    worker: await workerId(deps),
    base: deps.config.baseBranch,
    leaseMinutes: deps.config.leaseMinutes,
    claimedLabel: deps.config.labels.claimed,
    now: deps.now(),
  });
  if (held === undefined) return false;
  await deps.gh.createComment(pull.number, await failureSummary(deps, pull));
  await deps.gh.closePull(pull.number);
  await deps.gh.deleteBranch(pull.headRef);
  await updateClaim(deps.gh, held, { status: 'released' });
  await deps.gh.removeLabel(pull.number, deps.config.labels.claimed);
  await deps.gh.deleteBranch(held.claim.branch);
  const issue = linkedIssue(pull);
  if (issue !== undefined)
    await parkInTriage(
      deps,
      issue,
      `**Software factory** — pull request #${String(pull.number)} exceeded ${String(deps.config.maxRepairRounds)} repair rounds and was closed. ${retireState(deps, pull)} Removing \`${deps.config.labels.ready}\` and parking this issue in \`${deps.config.labels.triage}\` for maintainer review.`
    );
  return true;
}
