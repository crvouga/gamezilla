import { join } from 'node:path';
import { leaseEnd } from './factory-claim-records';
import { updateClaim, verifyClaim } from './factory-claims';
import { type FactoryConfig, repairLabel } from './factory-config';
import { type FactoryDeps, roleIdentityError } from './factory-context';
import { done, errorText, failed, type Outcome } from './factory-outcome';
import {
  platformGuardError,
  provenanceTrailers,
  type WorkerProvenance,
} from './factory-provenance';
import { isPaused } from './factory-queue';
import { classifyProtectedPaths, scopeViolations } from './factory-scope';
import { tail } from './factory-shell';
import {
  currentTask,
  isOutcome,
  type TaskState,
  writeTask,
} from './factory-task';

type Verified = { readonly ok: true; readonly lines: readonly string[] };

type VerifyFailure = {
  readonly ok: false;
  readonly command: string;
  readonly output: string;
};

export async function localVerify(
  deps: FactoryDeps,
  path: string
): Promise<Verified | VerifyFailure> {
  const lines: string[] = [];
  for (const command of deps.config.localVerify) {
    deps.log(`running ${command}`);
    const result = await deps.shell(command, path);
    if (result.status !== 0)
      return {
        ok: false,
        command,
        output: tail(`${result.stdout}\n${result.stderr}`, 8000),
      };
    lines.push(`- \`${command}\`: passed`);
  }
  return { ok: true, lines };
}

function quote(path: string): string {
  return `'${path.replaceAll("'", "'\\''")}'`;
}

export async function regressionGuard(
  deps: FactoryDeps,
  path: string,
  changed: readonly string[]
): Promise<string> {
  const command = deps.config.regressionTest;
  if (command === undefined) return 'Skipped: no regressionTest is configured.';
  const pattern = new RegExp(deps.config.testFilePattern);
  const tests = changed.filter((file) => pattern.test(file));
  if (tests.length === 0) return 'Warning: no test file was added or changed.';
  const top = await deps.git.topLevel(deps.cwd);
  const probe = join(deps.worktreeRoot, `guard-${deps.id().slice(0, 8)}`);
  await deps.git.addWorktree(top, {
    path: probe,
    branch: undefined,
    remoteRef: deps.config.baseBranch,
  });
  try {
    for (const file of tests)
      deps.files.write(
        join(probe, file),
        deps.files.read(join(path, file)) ?? ''
      );
    for (const setup of deps.config.worktreeSetup)
      await deps.shell(setup, probe);
    const result = await deps.shell(
      command.replace('{files}', tests.map(quote).join(' ')),
      probe
    );
    return result.status === 0
      ? `Warning: the changed tests (${tests.join(', ')}) also pass against ${deps.config.baseBranch}, so they may not reproduce the defect.`
      : `Passed: the changed tests (${tests.join(', ')}) fail against ${deps.config.baseBranch} and pass with this change.`;
  } finally {
    await deps.git.removeWorktree(top, probe);
  }
}

export type SubmitOptions = {
  readonly proposeProtected?: boolean;
  readonly provenance?: WorkerProvenance;
};

type Checked = {
  readonly verification: readonly string[];
  readonly changed: readonly string[];
  readonly tier1Hits: readonly string[];
  readonly tier2Hits: readonly string[];
  readonly provenance: WorkerProvenance;
};

type ScopeContext = {
  readonly task: TaskState;
  readonly provenance: WorkerProvenance;
  readonly changed: readonly string[];
  readonly hits: readonly string[];
};

function tier1Error(
  deps: FactoryDeps,
  scope: ScopeContext,
  options: SubmitOptions
): Outcome | undefined {
  if (scope.hits.length === 0 || options.proposeProtected) return undefined;
  return failed(
    'the change touches Tier 1 protected paths; revert them or submit a human-reviewed proposal with --propose-protected',
    {
      tier1: scope.hits,
      violations: scopeViolations(deps.config, {
        labels: [],
        headRef: scope.task.branch,
        body: '',
        changedPaths: scope.changed,
      }),
    }
  );
}

function tier2Error(
  deps: FactoryDeps,
  scope: ScopeContext,
  options: SubmitOptions
): Outcome | undefined {
  if (scope.hits.length === 0) return undefined;
  if (deps.config.reviewers.length === 0) {
    if (options.proposeProtected) return undefined;
    return failed(
      'the change touches Tier 2 review-protected paths and no independent reviewer is configured yet; revert them or submit a draft proposal with --propose-protected',
      {
        tier2: scope.hits,
        violations: scopeViolations(deps.config, {
          labels: [],
          headRef: scope.task.branch,
          body: '',
          changedPaths: scope.changed,
        }),
      }
    );
  }
  if (
    scope.provenance.platform === 'unknown' ||
    scope.provenance.vendor === 'unknown'
  )
    return failed(
      'Tier 2 review-protected changes require recorded platform and vendor provenance (--platform and --cli/--model or --vendor) so an independent reviewer on a different platform and vendor can verify them',
      { tier2: scope.hits, provenance: scope.provenance }
    );
  return undefined;
}

function scopeCheckError(
  deps: FactoryDeps,
  target: { readonly task: TaskState; readonly provenance: WorkerProvenance },
  changed: readonly string[],
  options: SubmitOptions
): Outcome | undefined {
  const { tier1, tier2 } = classifyProtectedPaths(deps.config, changed);
  const first = tier1Error(deps, { ...target, changed, hits: tier1 }, options);
  if (first !== undefined || tier1.length > 0) return first;
  return tier2Error(deps, { ...target, changed, hits: tier2 }, options);
}

async function preflight(
  deps: FactoryDeps,
  target: { readonly task: TaskState; readonly provenance: WorkerProvenance },
  options: SubmitOptions
): Promise<Checked | Outcome> {
  const path = target.task.worktreePath;
  const dirty = await deps.git.dirty(path);
  if (dirty.length > 0)
    return failed('commit or discard every change before submitting', {
      dirty,
    });
  if ((await deps.git.commitsSince(path, target.task.base)).length === 0)
    return failed(
      'there are no commits to submit; use release or close-fixed instead'
    );
  const verified = await localVerify(deps, path);
  if (!verified.ok)
    return failed(`local verification failed: ${verified.command}`, {
      command: verified.command,
      output: verified.output,
    });
  await deps.git.fetch(path, deps.config.baseBranch);
  const changed = await deps.git.changedFiles(
    path,
    `origin/${deps.config.baseBranch}`
  );
  const scopeError = scopeCheckError(deps, target, changed, options);
  if (scopeError !== undefined) return scopeError;
  const { tier1, tier2 } = classifyProtectedPaths(deps.config, changed);
  return {
    verification: verified.lines,
    changed,
    tier1Hits: tier1,
    tier2Hits: tier2,
    provenance: target.provenance,
  };
}

function isProposal(config: FactoryConfig, checked: Checked): boolean {
  return (
    checked.tier1Hits.length > 0 ||
    (checked.tier2Hits.length > 0 && config.reviewers.length === 0)
  );
}

function scopeSections(
  config: FactoryConfig,
  checked: Checked
): readonly string[] {
  if (checked.tier1Hits.length > 0)
    return [
      '',
      '## Governance proposal',
      `This draft pull request changes Tier 1 protected paths and cannot auto-merge. A maintainer must review it, apply \`${config.labels.allowGovernance}\`, mark it ready, and merge manually:`,
      ...checked.tier1Hits.map((path) => `- \`${path}\``),
    ];
  if (checked.tier2Hits.length > 0 && config.reviewers.length === 0)
    return [
      '',
      '## Review-protected proposal (Tier 2)',
      `No independent cross-platform reviewer is configured yet, so this draft pull request queues as a proposal without auto-merge. A maintainer can apply \`${config.labels.allowGovernance}\`, mark it ready, and merge manually:`,
      ...checked.tier2Hits.map((path) => `- \`${path}\``),
    ];
  if (checked.tier2Hits.length > 0)
    return [
      '',
      '## Review-protected scope (Tier 2)',
      `This pull request changes Tier 2 review-protected paths and needs an independent APPROVE review from a configured reviewer on a different platform and vendor than \`${checked.provenance.platform}/${checked.provenance.vendor}\` before \`factory-scope\` passes:`,
      ...checked.tier2Hits.map((path) => `- \`${path}\``),
    ];
  return [];
}

function pullBody(
  deps: FactoryDeps,
  task: TaskState,
  checked: Checked,
  guard: string
): string {
  return [
    ...(task.kind === 'issue' ? [`Fixes #${String(task.target)}`, ''] : []),
    '## Verification',
    ...checked.verification,
    '',
    '## Regression guard',
    guard,
    '',
    '## Scope',
    `${String(checked.changed.length)} files changed.`,
    ...scopeSections(deps.config, checked),
    '',
    ...provenanceTrailers(task.held.claim.worker, checked.provenance),
  ].join('\n');
}

async function openPull(
  deps: FactoryDeps,
  task: TaskState,
  body: string,
  draft: boolean
): Promise<number> {
  if (task.kind === 'repair') return task.target;
  const existing = (await deps.gh.openPulls()).find(
    (pull) => pull.headRef === task.branch
  );
  if (existing !== undefined) return existing.number;
  const issue = await deps.gh.issue(task.target);
  return deps.gh.createPull({
    title: issue.title,
    body,
    head: task.branch,
    base: deps.config.baseBranch,
    ...(draft ? { draft: true } : {}),
  });
}

async function label(
  deps: FactoryDeps,
  task: TaskState,
  pull: number
): Promise<void> {
  const { labels } = deps.config;
  await deps.gh.addLabels(pull, [labels.agent]);
  if (task.kind !== 'repair') return;
  await deps.gh.addLabels(pull, [repairLabel(deps.config, task.round)]);
  if (task.round > 1)
    await deps.gh.removeLabel(pull, repairLabel(deps.config, task.round - 1));
}

async function finish(deps: FactoryDeps, task: TaskState): Promise<void> {
  await updateClaim(deps.gh, task.held, { status: 'submitted' });
  await deps.gh.removeLabel(task.target, deps.config.labels.claimed);
  if (task.held.claim.branch !== task.branch)
    await deps.gh.deleteBranch(task.held.claim.branch);
  await writeTask(deps, { ...task, finished: true });
}

async function settleProposal(
  deps: FactoryDeps,
  task: TaskState,
  submitted: {
    readonly pull: number;
    readonly checked: Checked;
    readonly guard: string;
  }
): Promise<Outcome> {
  const { pull, checked, guard } = submitted;
  const paths = [...checked.tier1Hits, ...checked.tier2Hits];
  if (task.kind === 'repair') {
    await deps.gh.disableAutoMerge(pull);
    await deps.gh.createComment(
      pull,
      [
        `**Software factory** — \`${task.held.claim.worker}\` proposed changes to protected paths (${paths.map((path) => `\`${path}\``).join(', ')}).`,
        `Auto-merge was disabled; a maintainer must review and apply \`${deps.config.labels.allowGovernance}\` to merge.`,
      ].join(' ')
    );
  }
  await finish(deps, task);
  return done(`submitted protected-path proposal #${String(pull)} for review`, {
    pull,
    proposal: true,
    tier1Paths: checked.tier1Hits,
    tier2Paths: checked.tier2Hits,
    autoMerge: false,
    provenance: checked.provenance,
    regressionGuard: guard,
  });
}

async function settlePull(
  deps: FactoryDeps,
  task: TaskState,
  submitted: {
    readonly pull: number;
    readonly checked: Checked;
    readonly guard: string;
  }
): Promise<Outcome> {
  if (isProposal(deps.config, submitted.checked))
    return settleProposal(deps, task, submitted);
  const queue = await deps.gh.mergeQueueEnabled(deps.config.baseBranch);
  await deps.gh.enableAutoMerge(submitted.pull, !queue);
  await finish(deps, task);
  return done(`submitted #${String(submitted.pull)} with auto-merge armed`, {
    pull: submitted.pull,
    mergeQueue: queue,
    tier2Paths: submitted.checked.tier2Hits,
    provenance: submitted.checked.provenance,
    regressionGuard: submitted.guard,
  });
}

async function publish(
  deps: FactoryDeps,
  task: TaskState,
  checked: Checked
): Promise<Outcome> {
  const path = task.worktreePath;
  const guard = await regressionGuard(deps, path, checked.changed);
  const commits = await deps.git.commitsSince(path, task.base);
  for (const trailer of provenanceTrailers(
    task.held.claim.worker,
    checked.provenance
  ))
    if (commits.some((commit) => !commit.message.includes(trailer)))
      await deps.git.addTrailer(path, task.base, trailer);
  const still = await verifyClaim(deps.gh, task.held, deps.now());
  if (!still.ok)
    return failed(`the claim was lost before pushing: ${still.reason}`);
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return failed('the factory is paused; submission rejected before push', {
      paused: true,
    });
  try {
    await deps.git.push(path, task.branch);
  } catch (error) {
    return failed(
      `push to ${task.branch} was rejected; run \`git pull --no-rebase origin ${task.branch}\`, resolve any conflict, commit, and submit again`,
      { detail: errorText(error) }
    );
  }
  const pull = await openPull(
    deps,
    task,
    pullBody(deps, task, checked, guard),
    isProposal(deps.config, checked)
  );
  await label(deps, task, pull);
  return settlePull(deps, task, { pull, checked, guard });
}

async function renewLease(
  deps: FactoryDeps,
  task: TaskState
): Promise<TaskState> {
  if (isPaused(deps.config, await deps.gh.openIssues())) return task;
  const expires = leaseEnd(deps.now(), deps.config.leaseMinutes);
  const claim = await updateClaim(deps.gh, task.held, { expires_at: expires });
  const updated: TaskState = { ...task, held: { ...task.held, claim } };
  await writeTask(deps, updated);
  return updated;
}

async function runWithLeaseKeepAlive<T>(
  deps: FactoryDeps,
  initial: TaskState,
  work: () => Promise<T>
): Promise<{ readonly value: T; readonly task: TaskState }> {
  let current = await renewLease(deps, initial);
  const intervalMinutes = Math.max(
    1,
    Math.min(15, Math.floor(deps.config.leaseMinutes / 3))
  );
  const stop = deps.schedule?.(intervalMinutes * 60_000, () => {
    void renewLease(deps, current).then(
      (refreshed) => {
        current = refreshed;
      },
      () => undefined
    );
  });
  try {
    const value = await work();
    current = await renewLease(deps, current);
    return { value, task: current };
  } finally {
    stop?.();
  }
}

export async function submit(
  deps: FactoryDeps,
  options: SubmitOptions = {}
): Promise<Outcome> {
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return failed('the factory is paused; submission rejected', {
      paused: true,
    });
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  if (task.kind === 'goal')
    return failed('a goal task finishes with plan-submit, not submit');
  const provenance = options.provenance ?? task.provenance ?? deps.provenance;
  const guardError = platformGuardError(
    deps.config,
    provenance,
    deps.meteredEnvKeys
  );
  if (guardError !== undefined) return failed(guardError);
  const roleError = roleIdentityError(
    deps.config,
    'worker',
    await deps.gh.viewer()
  );
  if (roleError !== undefined) return failed(roleError);
  const held = await verifyClaim(deps.gh, task.held, deps.now());
  if (!held.ok) return failed(`the claim is no longer held: ${held.reason}`);
  const run = await runWithLeaseKeepAlive(deps, task, () =>
    preflight(deps, { task, provenance }, options)
  );
  if ('code' in run.value) return run.value;
  return publish(deps, run.task, run.value);
}
