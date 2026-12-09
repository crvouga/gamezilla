import { leaseEnd } from './factory-claim-records';
import { updateClaim, verifyClaim } from './factory-claims';
import type { FactoryDeps } from './factory-context';
import { done, failed, type Outcome } from './factory-outcome';
import { isPaused } from './factory-queue';
import {
  currentTask,
  isOutcome,
  type TaskState,
  writeTask,
} from './factory-task';

function plain(text: string): string {
  return text.replaceAll('<!--', '&lt;!--').trim();
}

export async function heartbeat(deps: FactoryDeps): Promise<Outcome> {
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return failed(
      'the factory is paused; stop work immediately and run release',
      { paused: true }
    );
  const check = await verifyClaim(deps.gh, task.held, deps.now());
  if (!check.ok)
    return failed(
      `the claim is no longer held: ${check.reason}; stop and run release`
    );
  const expires = leaseEnd(deps.now(), deps.config.leaseMinutes);
  const claim = await updateClaim(deps.gh, task.held, { expires_at: expires });
  await writeTask(deps, { ...task, held: { ...task.held, claim } });
  return done(`lease extended to ${expires}`, { leaseExpiresAt: expires });
}

async function dropWorkBranch(
  deps: FactoryDeps,
  task: TaskState
): Promise<void> {
  if (task.held.claim.branch !== task.branch) {
    await deps.gh.deleteBranch(task.held.claim.branch);
    return;
  }
  const head = await deps.gh.branchHead(task.branch);
  const pulls = await deps.gh.openPulls();
  const untouched = head !== undefined && head.sha === task.held.claim.claim;
  if (untouched && !pulls.some((pull) => pull.headRef === task.branch))
    await deps.gh.deleteBranch(task.branch);
}

async function letGo(
  deps: FactoryDeps,
  task: TaskState,
  note: string
): Promise<void> {
  await deps.gh.createComment(task.target, note);
  await updateClaim(deps.gh, task.held, { status: 'released' });
  await deps.gh.removeLabel(task.target, deps.config.labels.claimed);
  await dropWorkBranch(deps, task);
  await writeTask(deps, { ...task, finished: true });
}

export async function release(
  deps: FactoryDeps,
  reason: string
): Promise<Outcome> {
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  const check = await verifyClaim(deps.gh, task.held, deps.now());
  if (!check.ok) {
    await writeTask(deps, { ...task, finished: true });
    return done(
      `the claim had already lapsed (${check.reason}); nothing to release`
    );
  }
  await letGo(
    deps,
    task,
    `**Software factory** — \`${task.held.claim.worker}\` released this: ${plain(reason)}`
  );
  await deps.gh.addLabels(task.target, [deps.config.labels.triage]);
  return done(`released #${String(task.target)}`);
}

export async function closeFixed(
  deps: FactoryDeps,
  number: number,
  evidence: string
): Promise<Outcome> {
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return failed(
      'the factory is paused; closing issues is rejected while paused',
      { paused: true }
    );
  if (task.kind !== 'issue' || task.target !== number)
    return failed(`close-fixed needs the claim on issue #${String(number)}`);
  const check = await verifyClaim(deps.gh, task.held, deps.now());
  if (!check.ok) return failed(`the claim is no longer held: ${check.reason}`);
  await letGo(
    deps,
    task,
    `**Software factory** — already fixed on ${deps.config.baseBranch}; \`${task.held.claim.worker}\` could not reproduce it.\n\nEvidence:\n\n${plain(evidence)}`
  );
  await deps.gh.closeIssue(number);
  return done(`closed #${String(number)} as already fixed`);
}
