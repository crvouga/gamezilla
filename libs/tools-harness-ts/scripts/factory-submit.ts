import { join } from 'node:path';
import { updateClaim, verifyClaim } from './factory-claims';
import { allowsGovernance, repairLabel } from './factory-config';
import { type FactoryDeps, linkedLabels } from './factory-context';
import { done, errorText, failed, type Outcome } from './factory-outcome';
import { scopeViolations } from './factory-scope';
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

async function freshLabels(
  deps: FactoryDeps,
  task: TaskState
): Promise<readonly string[]> {
  const target =
    task.kind === 'repair' ? (await deps.gh.pull(task.target)).labels : [];
  const issue = await linkedLabels(deps, task.issue);
  return [...target, ...issue];
}

type Checked = {
  readonly verification: readonly string[];
  readonly changed: readonly string[];
  readonly allowGovernance: boolean;
};

async function preflight(
  deps: FactoryDeps,
  task: TaskState
): Promise<Checked | Outcome> {
  const path = task.worktreePath;
  const dirty = await deps.git.dirty(path);
  if (dirty.length > 0)
    return failed('commit or discard every change before submitting', {
      dirty,
    });
  if ((await deps.git.commitsSince(path, task.base)).length === 0)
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
  const labels = await freshLabels(deps, task);
  const allowGovernance = allowsGovernance(deps.config, labels);
  const violations = scopeViolations(deps.config, {
    labels: allowGovernance ? [deps.config.labels.allowGovernance] : [],
    headRef: task.branch,
    body: '',
    changedPaths: changed,
  });
  if (violations.length > 0)
    return failed('the change touches protected paths', { violations });
  return { verification: verified.lines, changed, allowGovernance };
}

function pullBody(task: TaskState, checked: Checked, guard: string): string {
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
    '',
    `Factory-Worker: ${task.held.claim.worker}`,
  ].join('\n');
}

async function openPull(
  deps: FactoryDeps,
  task: TaskState,
  body: string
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
  });
}

async function label(
  deps: FactoryDeps,
  task: TaskState,
  pull: number,
  checked: Checked
): Promise<void> {
  const { labels } = deps.config;
  await deps.gh.addLabels(pull, [
    labels.agent,
    ...(checked.allowGovernance ? [labels.allowGovernance] : []),
  ]);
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

async function publish(
  deps: FactoryDeps,
  task: TaskState,
  checked: Checked
): Promise<Outcome> {
  const path = task.worktreePath;
  const guard = await regressionGuard(deps, path, checked.changed);
  const trailer = `Factory-Worker: ${task.held.claim.worker}`;
  const commits = await deps.git.commitsSince(path, task.base);
  if (commits.some((commit) => !commit.message.includes(trailer)))
    await deps.git.addTrailer(path, task.base, trailer);
  const still = await verifyClaim(deps.gh, task.held, deps.now());
  if (!still.ok)
    return failed(`the claim was lost before pushing: ${still.reason}`);
  try {
    await deps.git.push(path, task.branch);
  } catch (error) {
    return failed(
      `push to ${task.branch} was rejected; run \`git pull --no-rebase origin ${task.branch}\`, resolve any conflict, commit, and submit again`,
      { detail: errorText(error) }
    );
  }
  const pull = await openPull(deps, task, pullBody(task, checked, guard));
  await label(deps, task, pull, checked);
  const queue = await deps.gh.mergeQueueEnabled(deps.config.baseBranch);
  await deps.gh.enableAutoMerge(pull, !queue);
  await finish(deps, task);
  return done(`submitted #${String(pull)} with auto-merge armed`, {
    pull,
    mergeQueue: queue,
    regressionGuard: guard,
  });
}

export async function submit(deps: FactoryDeps): Promise<Outcome> {
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  if (task.kind === 'goal')
    return failed('a goal task finishes with plan-submit, not submit');
  const held = await verifyClaim(deps.gh, task.held, deps.now());
  if (!held.ok) return failed(`the claim is no longer held: ${held.reason}`);
  const checked = await preflight(deps, task);
  if ('code' in checked) return checked;
  return publish(deps, task, checked);
}
