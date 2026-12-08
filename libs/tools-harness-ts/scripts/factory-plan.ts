import {
  arrayOf,
  type Guard,
  isSafeInteger,
  isString,
  objectOf,
  optional,
} from './checked-shape';
import { updateClaim, verifyClaim } from './factory-claims';
import type { FactoryConfig } from './factory-config';
import type { FactoryDeps } from './factory-context';
import type { FactoryIssue } from './factory-github';
import { done, failed, type Outcome } from './factory-outcome';
import { isPaused } from './factory-queue';
import { currentTask, isOutcome, writeTask } from './factory-task';

export type PlanChild = {
  readonly title: string;
  readonly body: string;
  readonly acceptanceCriteria: readonly string[];
  readonly blockedBy?: readonly number[];
};

const isPlanChild: Guard<PlanChild> = objectOf({
  title: isString,
  body: isString,
  acceptanceCriteria: arrayOf(isString),
  blockedBy: optional(arrayOf(isSafeInteger)),
});

function childErrors(child: unknown, index: number): readonly string[] {
  if (!isPlanChild(child))
    return [`child ${String(index)} needs title, body and acceptanceCriteria`];
  const errors: string[] = [];
  if (child.title.trim() === '' || child.title.length > 200)
    errors.push(`child ${String(index)} needs a title of 1 to 200 characters`);
  if (
    child.acceptanceCriteria.filter((line) => line.trim() !== '').length === 0
  )
    errors.push(
      `child ${String(index)} needs at least one acceptance criterion`
    );
  for (const blocker of child.blockedBy ?? [])
    if (blocker < 0 || blocker >= index)
      errors.push(
        `child ${String(index)} may only be blocked by an earlier child, not ${String(blocker)}`
      );
  return errors;
}

export function planErrors(
  config: FactoryConfig,
  plan: unknown
): readonly string[] {
  if (!Array.isArray(plan))
    return ['the plan must be a JSON array of children'];
  if (plan.length === 0 || plan.length > config.maxChildIssuesPerGoal)
    return [
      `the plan must have 1 to ${String(config.maxChildIssuesPerGoal)} children`,
    ];
  return plan.flatMap((child: unknown, index) => childErrors(child, index));
}

function childMarker(goal: number, index: number): string {
  return `<!-- factory-child ${JSON.stringify({ goal, index })} -->`;
}

export function childBody(
  goal: number,
  index: number,
  child: PlanChild,
  numbers: readonly number[]
): string {
  const blockers = (child.blockedBy ?? []).map(
    (blocker) => `Blocked by #${String(numbers[blocker] ?? 0)}`
  );
  return [
    child.body.trim(),
    '',
    '## Acceptance criteria',
    ...child.acceptanceCriteria.map((line) => `- [ ] ${line.trim()}`),
    '',
    `Parent: #${String(goal)}`,
    ...blockers,
    '',
    childMarker(goal, index),
  ].join('\n');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function existingChildren(
  deps: FactoryDeps,
  goal: FactoryIssue
): Promise<ReadonlyMap<number, number>> {
  const found = new Map<number, number>();
  const marker = /<!-- factory-child (\{[^\n]*?\}) -->/;
  for (const issue of await deps.gh.issuesSince(goal.createdAt)) {
    const raw = marker.exec(issue.body)?.[1];
    const parsed = raw === undefined ? undefined : parseJson(raw);
    if (
      objectOf({ goal: isSafeInteger, index: isSafeInteger })(parsed) &&
      parsed.goal === goal.number
    )
      found.set(parsed.index, issue.number);
  }
  return found;
}

async function createChildren(
  deps: FactoryDeps,
  goal: FactoryIssue,
  plan: readonly PlanChild[]
): Promise<readonly number[]> {
  const existing = await existingChildren(deps, goal);
  const numbers: number[] = [];
  for (const [index, child] of plan.entries()) {
    const known = existing.get(index);
    numbers.push(
      known ??
        (await deps.gh.createIssue({
          title: child.title.trim(),
          body: childBody(goal.number, index, child, numbers),
          labels: [deps.config.labels.ready],
        }))
    );
  }
  return numbers;
}

function parsedPlan(
  config: FactoryConfig,
  planText: string
): readonly PlanChild[] | Outcome {
  const plan = parseJson(planText);
  const errors =
    plan === undefined
      ? ['the plan is not valid JSON']
      : planErrors(config, plan);
  if (errors.length > 0 || !arrayOf(isPlanChild)(plan))
    return failed('the plan is invalid', { errors });
  return plan;
}

export async function planSubmit(
  deps: FactoryDeps,
  goalNumber: number,
  planText: string
): Promise<Outcome> {
  const task = await currentTask(deps);
  if (isOutcome(task)) return task;
  if (task.kind !== 'goal' || task.target !== goalNumber)
    return failed(`plan-submit needs the claim on goal #${String(goalNumber)}`);
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return failed('the factory is paused; plan submission rejected', {
      paused: true,
    });
  const plan = parsedPlan(deps.config, planText);
  if ('code' in plan) return plan;
  const check = await verifyClaim(deps.gh, task.held, deps.now());
  if (!check.ok) return failed(`the claim is no longer held: ${check.reason}`);
  const goal = await deps.gh.issue(goalNumber);
  const children = await createChildren(deps, goal, plan);
  await deps.gh.createComment(
    goalNumber,
    [
      `**Software factory** — planned by \`${task.held.claim.worker}\`:`,
      '',
      ...children.map((child) => `- #${String(child)}`),
    ].join('\n')
  );
  const { labels } = deps.config;
  await deps.gh.removeLabel(goalNumber, labels.goal);
  await deps.gh.addLabels(goalNumber, [labels.planned]);
  await updateClaim(deps.gh, task.held, { status: 'submitted' });
  await deps.gh.removeLabel(goalNumber, labels.claimed);
  await deps.gh.deleteBranch(task.held.claim.branch);
  await writeTask(deps, { ...task, finished: true });
  const trusted = deps.config.trusted.includes(
    task.held.claim.worker.split('@')[0] ?? ''
  );
  return done(`created ${String(children.length)} child issues`, {
    children,
    ...(trusted
      ? {}
      : {
          warning:
            'your login is not in trusted, so workers will not pick these children up',
        }),
  });
}
