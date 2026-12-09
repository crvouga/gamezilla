import { join } from 'node:path';
import {
  goalLockBranch,
  issueBranch,
  linkedIssue,
  lockTarget,
  repairLockBranch,
} from './factory-branches';
import { activeClaim, type ClaimKind } from './factory-claim-records';
import { acquireClaim, type HeldClaim, updateClaim } from './factory-claims';
import {
  type FactoryDeps,
  goalThreadTitle,
  issueThreadTitle,
  linkedLabels,
  repairThreadTitle,
  roleIdentityError,
  UNTRUSTED_NOTICE,
  workerId,
  wrapUntrusted,
} from './factory-context';
import type {
  FactoryBranch,
  FactoryIssue,
  FactoryPull,
} from './factory-github';
import {
  disarmAutoMerge,
  reap,
  retire,
  updateBehind,
} from './factory-housekeeping';
import { done, errorText, failed, idle, type Outcome } from './factory-outcome';
import {
  platformGuardError,
  provenanceTrailers,
  type WorkerProvenance,
} from './factory-provenance';
import {
  exhaustedPulls,
  failingChecks,
  type RepairCandidate,
  repairCandidates,
} from './factory-pulls';
import {
  goalCandidates,
  isPaused,
  issueCandidates,
  type QueueView,
  quotaBudgetKey,
} from './factory-queue';
import { allowsGovernance } from './factory-scope';
import { type TaskState, writeTask } from './factory-task';

export type Role = 'worker' | 'planner';

type Workspace = {
  readonly slug: string;
  readonly branch: string | undefined;
  readonly remoteRef: string;
};

type ClaimTarget = {
  readonly kind: ClaimKind;
  readonly target: number;
  readonly branch: string;
  readonly provenance: WorkerProvenance;
};

async function claim(
  deps: FactoryDeps,
  spec: ClaimTarget
): Promise<HeldClaim | undefined> {
  return acquireClaim(deps.gh, {
    kind: spec.kind,
    target: spec.target,
    branch: spec.branch,
    worker: await workerId(deps, spec.provenance.platform),
    base: deps.config.baseBranch,
    leaseMinutes: deps.config.leaseMinutes,
    claimedLabel: deps.config.labels.claimed,
    now: deps.now(),
    provenance: spec.provenance,
  });
}

async function openWorktree(
  deps: FactoryDeps,
  held: HeldClaim,
  workspace: Workspace
): Promise<{ readonly path: string; readonly base: string }> {
  const top = await deps.git.topLevel(deps.cwd);
  const base = await deps.git.fetch(top, workspace.remoteRef);
  const path = join(
    deps.worktreeRoot,
    `${workspace.slug}-${held.claim.claim.slice(0, 7)}`
  );
  await deps.git.addWorktree(top, {
    path,
    branch: workspace.branch,
    remoteRef: workspace.remoteRef,
  });
  for (const command of deps.config.worktreeSetup) {
    const result = await deps.shell(command, path);
    if (result.status !== 0)
      throw new Error(`worktree setup \`${command}\` failed: ${result.stderr}`);
  }
  return { path, base };
}

async function abandon(
  deps: FactoryDeps,
  held: HeldClaim,
  reason: string
): Promise<Outcome> {
  await deps.gh.createComment(
    held.claim.target,
    `**Software factory** — \`${held.claim.worker}\` could not start: ${reason}`
  );
  await updateClaim(deps.gh, held, { status: 'released' });
  await deps.gh.deleteBranch(held.claim.branch);
  await deps.gh.removeLabel(held.claim.target, deps.config.labels.claimed);
  return failed(
    `claimed #${String(held.claim.target)} but could not start: ${reason}`
  );
}

type Prepared = {
  readonly held: HeldClaim;
  readonly provenance: WorkerProvenance;
  readonly threadTitle: string;
  readonly workspace: Workspace;
  readonly task: (path: string, base: string) => TaskState;
  readonly describe: (task: TaskState) => Promise<Record<string, unknown>>;
};

async function start(deps: FactoryDeps, prepared: Prepared): Promise<Outcome> {
  const { held, provenance } = prepared;
  try {
    const { path, base } = await openWorktree(deps, held, prepared.workspace);
    const task = prepared.task(path, base);
    await writeTask(deps, task);
    const details = await prepared.describe(task);
    return done(`claimed ${task.kind} #${String(task.target)}`, {
      ...details,
      threadTitle: prepared.threadTitle,
      kind: task.kind,
      number: task.target,
      worktreePath: path,
      branch: task.branch,
      worker: held.claim.worker,
      provenance,
      leaseExpiresAt: held.claim.expires_at,
      heartbeatEveryMinutes: Math.min(
        15,
        Math.floor(deps.config.leaseMinutes / 3)
      ),
      commitTrailer: `Factory-Worker: ${held.claim.worker}`,
      commitTrailers: provenanceTrailers(held.claim.worker, provenance),
      protectedPaths: deps.config.protectedPaths,
      reviewProtectedPaths: deps.config.reviewProtectedPaths,
      allowGovernanceChange: task.allowGovernance,
      cli: deps.cli,
      instructionsFile: deps.instructionsFile,
      instructions: deps.instructions[task.kind],
      untrustedNotice: UNTRUSTED_NOTICE,
    });
  } catch (error) {
    return abandon(deps, held, errorText(error));
  }
}

function issueFields(issue: FactoryIssue): Record<string, unknown> {
  return {
    title: wrapUntrusted(`issue #${String(issue.number)} title`, issue.title),
    body: wrapUntrusted(`issue #${String(issue.number)} body`, issue.body),
    labels: issue.labels,
  };
}

async function startIssue(
  deps: FactoryDeps,
  issue: FactoryIssue,
  held: HeldClaim,
  provenance: WorkerProvenance
): Promise<Outcome> {
  const branch = issueBranch(issue.number);
  return start(deps, {
    held,
    provenance,
    threadTitle: issueThreadTitle(issue.number, issue.title),
    workspace: {
      slug: `issue-${String(issue.number)}`,
      branch,
      remoteRef: branch,
    },
    task: (worktreePath, base) => ({
      kind: 'issue',
      target: issue.number,
      issue: issue.number,
      branch,
      base,
      round: 0,
      worktreePath,
      allowGovernance: allowsGovernance(deps.config, issue.labels),
      provenance,
      held,
      finished: false,
    }),
    describe: async () => ({
      ...issueFields(issue),
      failingLogs: '',
      repairRound: 0,
    }),
  });
}

async function repairLogs(
  deps: FactoryDeps,
  pull: FactoryPull
): Promise<string> {
  const parts: string[] = [];
  if (pull.mergeState === 'DIRTY')
    parts.push(
      `The branch conflicts with ${deps.config.baseBranch}: merge origin/${deps.config.baseBranch} and resolve the conflicts.`
    );
  for (const name of failingChecks(deps.config, pull)) {
    const check = pull.checks.find((entry) => entry.name === name);
    const log = check === undefined ? '' : await deps.gh.failedLog(check.url);
    parts.push(`## ${name} failed (${check?.url ?? 'no url'})\n${log}`);
  }
  return parts.join('\n\n');
}

async function startRepair(
  deps: FactoryDeps,
  candidate: RepairCandidate,
  held: HeldClaim,
  provenance: WorkerProvenance
): Promise<Outcome> {
  const { pull, round } = candidate;
  const issue = linkedIssue(pull);
  const labels = [...pull.labels, ...(await linkedLabels(deps, issue))];
  return start(deps, {
    held,
    provenance,
    threadTitle: repairThreadTitle(
      pull.number,
      round,
      deps.config.maxRepairRounds,
      pull.title
    ),
    workspace: {
      slug: `pr-${String(pull.number)}-r${String(round)}`,
      branch: pull.headRef,
      remoteRef: pull.headRef,
    },
    task: (worktreePath, base) => ({
      kind: 'repair',
      target: pull.number,
      ...(issue === undefined ? {} : { issue }),
      branch: pull.headRef,
      base,
      round,
      worktreePath,
      allowGovernance: allowsGovernance(deps.config, labels),
      provenance,
      held,
      finished: false,
    }),
    describe: async () => ({
      title: wrapUntrusted(
        `pull request #${String(pull.number)} title`,
        pull.title
      ),
      body: wrapUntrusted(
        `pull request #${String(pull.number)} body`,
        pull.body
      ),
      labels: pull.labels,
      linkedIssue: issue ?? null,
      failingLogs: wrapUntrusted(
        `pull request #${String(pull.number)} failing checks`,
        await repairLogs(deps, pull)
      ),
      repairRound: round,
      maxRepairRounds: deps.config.maxRepairRounds,
    }),
  });
}

async function startGoal(
  deps: FactoryDeps,
  goal: FactoryIssue,
  held: HeldClaim,
  provenance: WorkerProvenance
): Promise<Outcome> {
  return start(deps, {
    held,
    provenance,
    threadTitle: goalThreadTitle(goal.number, goal.title),
    workspace: {
      slug: `goal-${String(goal.number)}`,
      branch: undefined,
      remoteRef: deps.config.baseBranch,
    },
    task: (worktreePath, base) => ({
      kind: 'goal',
      target: goal.number,
      issue: goal.number,
      branch: '',
      base,
      round: 0,
      worktreePath,
      allowGovernance: false,
      provenance,
      held,
      finished: false,
    }),
    describe: async () => ({
      ...issueFields(goal),
      failingLogs: '',
      repairRound: 0,
      maxChildIssues: deps.config.maxChildIssuesPerGoal,
    }),
  });
}

async function claimWork(
  deps: FactoryDeps,
  view: QueueView,
  provenance: WorkerProvenance
): Promise<Outcome | undefined> {
  for (const pull of exhaustedPulls(deps.config, view))
    await retire(deps, pull);
  for (const candidate of repairCandidates(deps.config, view)) {
    const branch = repairLockBranch(candidate.pull.number, candidate.round);
    const held = await claim(deps, {
      kind: 'repair',
      target: candidate.pull.number,
      branch,
      provenance,
    });
    if (held !== undefined)
      return startRepair(deps, candidate, held, provenance);
  }
  for (const issue of issueCandidates(deps.config, view)) {
    const held = await claim(deps, {
      kind: 'issue',
      target: issue.number,
      branch: issueBranch(issue.number),
      provenance,
    });
    if (held !== undefined) return startIssue(deps, issue, held, provenance);
  }
  return undefined;
}

async function claimGoal(
  deps: FactoryDeps,
  view: QueueView,
  provenance: WorkerProvenance
): Promise<Outcome | undefined> {
  for (const goal of goalCandidates(deps.config, view)) {
    const held = await claim(deps, {
      kind: 'goal',
      target: goal.number,
      branch: goalLockBranch(goal.number),
      provenance,
    });
    if (held !== undefined) return startGoal(deps, goal, held, provenance);
  }
  return undefined;
}

async function housekeeping(
  deps: FactoryDeps,
  pulls: readonly FactoryPull[]
): Promise<void> {
  try {
    await reap(deps, pulls);
    await updateBehind(deps, pulls);
  } catch (error) {
    deps.log(`housekeeping skipped: ${errorText(error)}`);
  }
}

async function disarmWhenPaused(deps: FactoryDeps): Promise<readonly number[]> {
  try {
    return await disarmAutoMerge(deps, await deps.gh.openPulls());
  } catch (error) {
    deps.log(`could not disarm auto-merge while paused: ${errorText(error)}`);
    return [];
  }
}

type LiveClaimCounts = {
  readonly total: number;
  readonly byBudget: ReadonlyMap<string, number>;
};

async function collectLiveClaims(
  deps: FactoryDeps,
  branches: readonly FactoryBranch[]
): Promise<LiveClaimCounts> {
  let total = 0;
  const byBudget = new Map<string, number>();
  for (const entry of branches) {
    const target = lockTarget(entry.branch);
    if (target === undefined) continue;
    const live = activeClaim(
      await deps.gh.comments(target),
      deps.now(),
      entry.branch
    );
    if (live === undefined) continue;
    total += 1;
    const key = quotaBudgetKey({
      cli: live.claim.cli ?? 'unknown',
      model: live.claim.model ?? 'unknown',
      vendor: live.claim.vendor ?? 'unknown',
    });
    if (key !== undefined) byBudget.set(key, (byBudget.get(key) ?? 0) + 1);
  }
  return { total, byBudget };
}

async function capacityOutcome(
  deps: FactoryDeps,
  branches: readonly FactoryBranch[],
  provenance: WorkerProvenance
): Promise<Outcome | undefined> {
  const counts = await collectLiveClaims(deps, branches);
  const globalMax = deps.config.maxActiveClaims;
  if (globalMax !== undefined && counts.total >= globalMax)
    return idle(
      `factory active claim capacity is full (${String(counts.total)}/${String(globalMax)} active claims)`,
      {
        paused: false,
        capacityFull: true,
        activeClaims: counts.total,
        maxActiveClaims: globalMax,
      }
    );
  const budgetKey = quotaBudgetKey(provenance);
  const budget =
    budgetKey === undefined ? undefined : deps.config.quotaBudgets[budgetKey];
  if (budgetKey === undefined || budget === undefined) return undefined;
  const activeClaims = counts.byBudget.get(budgetKey) ?? 0;
  if (activeClaims < budget.maxActiveClaims) return undefined;
  return idle(
    `quota budget for ${budgetKey} is full (${String(activeClaims)}/${String(budget.maxActiveClaims)} active claims)`,
    {
      paused: false,
      quotaLimited: true,
      budgetKey,
      activeClaims,
      maxActiveClaims: budget.maxActiveClaims,
    }
  );
}

export async function next(
  deps: FactoryDeps,
  role: Role,
  provenanceOverride?: WorkerProvenance
): Promise<Outcome> {
  const issues = await deps.gh.openIssues();
  if (isPaused(deps.config, issues)) {
    const disarmed = await disarmWhenPaused(deps);
    return idle('the factory is paused', { paused: true, disarmed });
  }
  const provenance = provenanceOverride ?? deps.provenance;
  const guardError = platformGuardError(
    deps.config,
    provenance,
    deps.meteredEnvKeys
  );
  if (guardError !== undefined) return failed(guardError);
  const viewer = await deps.gh.viewer();
  const roleError = roleIdentityError(deps.config, role, viewer);
  if (roleError !== undefined) return failed(roleError);
  const pulls = await deps.gh.openPulls();
  await housekeeping(deps, pulls);
  const branches = await deps.gh.branches('factory');
  const limited = await capacityOutcome(deps, branches, provenance);
  if (limited !== undefined) return limited;
  const view: QueueView = { issues, pulls, branches };
  const outcome =
    role === 'planner'
      ? await claimGoal(deps, view, provenance)
      : await claimWork(deps, view, provenance);
  return outcome ?? idle('nothing to do', { paused: false });
}
