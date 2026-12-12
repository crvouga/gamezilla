// @io-wall-ok filesystem
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { capture } from '@pkgs/os-server-ts/command';
import { isBlockingCiTask, PR_TASKS } from './ci-stage';
import { lockScope } from './pr-lock-scope';
import { toolchainsFor } from './task-toolchains';
import type { DryRunTask, TurboDryRun } from './turbo-dry-run-projection';
import { browserTask, solverTask } from './verify-browser-tasks';
import type { TaskCosts } from './verify-task-costs';

export const PR_TASK_SECONDS = 60;

export type Change = {
  readonly path: string;
  readonly deleted: boolean;
  readonly workspaceOnly?: boolean;
};

export type PrSelection = {
  readonly tasks: readonly DryRunTask[];
  readonly deferred: readonly (readonly [taskId: string, reason: string])[];
  readonly everything: string | null;
};

const NO_OP = '<NONEXISTENT>';
const RANGE_TASK = '@libs/tools-harness-ts#verify:secrets';
const WORKSPACE_TIERS = ['apps', 'libs', 'pkgs'];
const MAX_GRAPH_STEPS = Number.MAX_SAFE_INTEGER;

const ALLOWED_PR_PREREQUISITES: ReadonlySet<string> = new Set([
  '@apps/product-ts#build',
  '@libs/tools-harness-ts#generate:identity',
  '@libs/tools-harness-ts#generate:brand-artifacts',
]);

export function selectPrTasks(
  dryRun: TurboDryRun,
  changes: readonly Change[],
  context: { readonly packages: ReadonlySet<string>; readonly costs: TaskCosts }
): PrSelection {
  const byId = new Map(dryRun.tasks.map((task) => [task.taskId, task]));
  const everything = unboundedChange(dryRun, changes, context.packages);
  const reached = reachedBy(byId, changes);
  const tasks: DryRunTask[] = [];
  const deferred: [string, string][] = [];
  for (const task of dryRun.tasks) {
    if (task.command === NO_OP || !isBlockingCiTask(task.taskId, PR_TASKS))
      continue;
    if (everything === null && !reached(task.taskId)) continue;
    const reason = deferredReason(task, byId, context.costs, changes);
    if (reason === null) tasks.push(task);
    else deferred.push([task.taskId, reason]);
  }
  return { tasks, deferred, everything };
}

export function describePrSelection(
  selection: PrSelection,
  changes: readonly Change[]
): readonly string[] {
  const reach =
    selection.everything === null
      ? `${String(changes.length)} changed paths reach`
      : `${selection.everything}, so the diff reaches`;
  const summary = `turbo-ci-run: pull request: ${reach} ${String(selection.tasks.length)} gate tasks it verifies`;
  if (selection.deferred.length === 0) return [summary];
  const deferredLines = selection.deferred.map(
    ([taskId, reason]) => `  deferred  ${taskId} (${reason})`
  );
  return [
    summary,
    ...deferredLines,
    `::warning::PR gate deferred ${String(selection.deferred.length)} structural task(s) to full verification (Verify Merge Queue / verify-full.yml): ${selection.deferred.map(([taskId]) => taskId).join(', ')}`,
  ];
}

function reachedBy(
  byId: ReadonlyMap<string, DryRunTask>,
  changes: readonly Change[]
): (taskId: string) => boolean {
  const memo = new Map<string, boolean>();
  return (taskId: string): boolean => {
    const known = memo.get(taskId);
    if (known !== undefined) return known;
    const result = reachesChange(taskId, byId, changes);
    memo.set(taskId, result);
    return result;
  };
}

function directlyReached(
  task: DryRunTask,
  taskId: string,
  changes: readonly Change[]
): boolean {
  return (
    task.readsChange === true ||
    taskId === RANGE_TASK ||
    ownsChange(task, changes)
  );
}

function reachesChange(
  start: string,
  byId: ReadonlyMap<string, DryRunTask>,
  changes: readonly Change[]
): boolean {
  const seen = new Set<string>([start]);
  const pending = [start];
  for (let step = 0; step < MAX_GRAPH_STEPS; step++) {
    const taskId = pending.pop();
    if (taskId === undefined) return false;
    const task = byId.get(taskId);
    if (task === undefined) continue;
    if (directlyReached(task, taskId, changes)) return true;
    for (const dependency of dependencies(task)) {
      if (seen.has(dependency)) continue;
      seen.add(dependency);
      pending.push(dependency);
    }
  }
  throw new Error(`reachability from ${start} exceeded its step bound`);
}

function ownsChange(task: DryRunTask, changes: readonly Change[]): boolean {
  if (task.directory === '') return false;
  const definitions = `${task.directory}/turbo.json`;
  return changes.some(
    (change) =>
      change.path === definitions ||
      (change.deleted && change.path.startsWith(`${task.directory}/`))
  );
}

function unboundedChange(
  dryRun: TurboDryRun,
  changes: readonly Change[],
  packages: ReadonlySet<string>
): string | null {
  const global = new Set(Object.keys(dryRun.globalCacheInputs?.files ?? {}));
  for (const { path, deleted, workspaceOnly } of changes) {
    if (path === 'bun.lock' && workspaceOnly === true) continue;
    if (global.has(path)) return `${path} is a global turbo input`;
    if (!(path.includes('/') || path.endsWith('.md')))
      return `${path} configures every package`;
    if (deleted && !packages.has(path.split('/').slice(0, 2).join('/')))
      return `${path} was deleted outside every package`;
  }
  return null;
}

function scopeDeferReason(
  taskId: string,
  changes: readonly Change[]
): string | null {
  if (
    taskId === '@libs/infra-server-ts#test' &&
    !changes.some((change) => change.path.startsWith('libs/infra-'))
  )
    return 'validates infrastructure with OpenTofu and Conftest';
  return null;
}

function deferredReason(
  task: DryRunTask,
  byId: ReadonlyMap<string, DryRunTask>,
  costs: TaskCosts,
  changes: readonly Change[]
): string | null {
  const scoped = scopeDeferReason(task.taskId, changes);
  if (scoped !== null) return scoped;
  if (browserTask(task.taskId)) return 'drives a browser';
  if (solverTask(task.taskId)) return 'runs the model-checking solver';
  if (toolchainsFor([task.taskId]).length > 0)
    return 'runs formal verification toolchains';
  const prerequisite = workingPrerequisite(task, byId);
  if (prerequisite !== undefined) return `needs ${prerequisite} first`;
  const seconds = costs[task.taskId] ?? 0;
  return seconds > PR_TASK_SECONDS ? `measured ${String(seconds)}s` : null;
}

function workingPrerequisite(
  task: DryRunTask,
  byId: ReadonlyMap<string, DryRunTask>
): string | undefined {
  const seen = new Set<string>();
  const pending = [...dependencies(task)];
  for (let step = 0; step < MAX_GRAPH_STEPS; step++) {
    const taskId = pending.pop();
    if (taskId === undefined) return undefined;
    if (seen.has(taskId)) continue;
    seen.add(taskId);
    if (ALLOWED_PR_PREREQUISITES.has(taskId)) continue;
    const dependency = byId.get(taskId);
    if (dependency === undefined) continue;
    if (dependency.command !== NO_OP) return taskId;
    pending.push(...dependencies(dependency));
  }
  throw new Error(`prerequisites of ${task.taskId} exceeded their step bound`);
}

function dependencies(task: DryRunTask): readonly string[] {
  return Array.isArray(task.dependencies)
    ? task.dependencies.filter((dep): dep is string => typeof dep === 'string')
    : [];
}

function diffChanges(refs: readonly string[], cwd: string): Change[] {
  const diff = capture(
    'git',
    ['diff', '--name-status', '--no-renames', '-z', ...refs, '--'],
    { cwd }
  );
  if (diff.status !== 0)
    throw new Error(
      `pr-selection: git diff ${refs.join('..')}: ${diff.stderr.trim()}`
    );
  const fields = diff.stdout.split('\0');
  const changes: Change[] = [];
  for (let index = 0; index < fields.length - 1; index += 2)
    changes.push({
      path: fields[index + 1] ?? '',
      deleted: fields[index] === 'D',
    });
  return changes;
}

export function localPrChanges(range: string, cwd: string): readonly Change[] {
  const untracked = capture(
    'git',
    ['ls-files', '--others', '--exclude-standard', '-z'],
    { cwd }
  );
  if (untracked.status !== 0)
    throw new Error(`pr-selection: git ls-files: ${untracked.stderr.trim()}`);
  const pending = [
    ...diffChanges(['HEAD'], cwd),
    ...untracked.stdout
      .split('\0')
      .filter(Boolean)
      .map((path) => ({ path, deleted: false })),
  ];
  if (pending.length === 0) return prChanges(range, cwd);
  const ancestor = capture(
    'git',
    ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'],
    { cwd }
  );
  if (ancestor.status === 0) return pending;
  return [...prChanges(range, cwd), ...pending];
}

export function prChanges(range: string, cwd: string): readonly Change[] {
  const [base = '', head = ''] = range.split('..');
  const changes = diffChanges([base, head], cwd);
  if (!changes.some((change) => change.path === 'bun.lock' && !change.deleted))
    return changes;
  const scoped = lockScope(base, head, cwd);
  if (scoped === null) return changes;
  return [
    ...changes.map((change) =>
      change.path === 'bun.lock' ? { ...change, workspaceOnly: true } : change
    ),
    ...scoped.map((path) => ({ path: `${path}/turbo.json`, deleted: false })),
  ];
}

export function packageDirectories(root: string): ReadonlySet<string> {
  const directories = new Set<string>();
  for (const tier of WORKSPACE_TIERS) {
    if (!existsSync(join(root, tier))) continue;
    for (const name of readdirSync(join(root, tier)))
      if (existsSync(join(root, tier, name, 'package.json')))
        directories.add(`${tier}/${name}`);
  }
  return directories;
}
