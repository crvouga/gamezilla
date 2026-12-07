import {
  escalationLockBranch,
  linkedIssue,
  lockTarget,
} from './factory-branches';
import {
  activeClaim,
  expiryComment,
  lapsedClaims,
} from './factory-claim-records';
import { acquireClaim, updateClaim } from './factory-claims';
import { type FactoryDeps, workerId, wrapUntrusted } from './factory-context';
import type { FactoryBranch, FactoryPull } from './factory-github';
import { errorText } from './factory-outcome';
import { behindPulls, failingChecks } from './factory-pulls';

export type ReapReport = {
  readonly expired: readonly string[];
  readonly deleted: readonly string[];
};

type ReapStep = {
  readonly expired: boolean;
  readonly deleted: boolean;
};

async function reapBranch(
  deps: FactoryDeps,
  entry: FactoryBranch,
  pulls: readonly FactoryPull[]
): Promise<ReapStep> {
  const target = lockTarget(entry.branch);
  if (target === undefined) return { expired: false, deleted: false };
  const now = deps.now();
  const comments = await deps.gh.comments(target);
  if (activeClaim(comments, now, entry.branch) !== undefined)
    return { expired: false, deleted: false };
  const lapsed = lapsedClaims(comments, now, entry.branch);
  for (const record of lapsed)
    await deps.gh.createComment(
      target,
      expiryComment(record.claim, 'the lease expired and the lock was freed')
    );
  const expired = lapsed.length > 0;
  if (expired && activeClaim(comments, now) === undefined)
    await deps.gh.removeLabel(target, deps.config.labels.claimed);
  if (pulls.some((pull) => pull.headRef === entry.branch))
    return { expired, deleted: false };
  const head = await deps.gh.branchHead(entry.branch);
  const graceMs = deps.config.reapGraceMinutes * 60_000;
  if (head === undefined || now.getTime() - Date.parse(head.date) <= graceMs)
    return { expired, deleted: false };
  await deps.gh.deleteBranch(entry.branch);
  return { expired, deleted: true };
}

export async function reap(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<ReapReport> {
  const expired: string[] = [];
  const deleted: string[] = [];
  for (const entry of await deps.gh.branches('factory')) {
    const step = await reapBranch(deps, entry, pulls);
    if (step.expired) expired.push(entry.branch);
    if (step.deleted) deleted.push(entry.branch);
  }
  return { expired, deleted };
}

export async function updateBehind(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<readonly number[]> {
  const behind = behindPulls(deps.config, pulls);
  if (behind.length === 0) return [];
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

async function failureSummary(
  deps: FactoryDeps,
  pull: FactoryPull
): Promise<string> {
  const checks = failingChecks(deps.config, pull);
  const failing = pull.checks.find((check) => checks.includes(check.name));
  const log = failing === undefined ? '' : await deps.gh.failedLog(failing.url);
  const state =
    pull.mergeState === 'DIRTY'
      ? 'The branch conflicts with the base branch.'
      : `Failing required checks: ${checks.join(', ')}.`;
  return [
    `**Software factory** — #${String(pull.number)} still fails after ${String(deps.config.maxRepairRounds)} repair rounds, so it needs a person. ${state}`,
    '',
    '```text',
    wrapUntrusted('last failing log', log.slice(-4000)).replaceAll(
      '```',
      "'''"
    ),
    '```',
  ].join('\n');
}

export async function escalate(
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
  const issue = linkedIssue(pull);
  const human = deps.config.labels.human;
  await deps.gh.addLabels(pull.number, [human]);
  if (issue !== undefined) await deps.gh.addLabels(issue, [human]);
  await deps.gh.createComment(pull.number, await failureSummary(deps, pull));
  await updateClaim(deps.gh, held, { status: 'released' });
  await deps.gh.removeLabel(pull.number, deps.config.labels.claimed);
  await deps.gh.deleteBranch(held.claim.branch);
  return true;
}
