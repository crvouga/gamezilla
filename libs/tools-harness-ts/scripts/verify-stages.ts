import { present } from '@pkgs/assert-root-shared-ts/present';
import type { VerifyTask } from './verify-shards';
import {
  uncachedDependents,
  uncachedTaskGroups,
} from './verify-uncached-tasks';

type TaskIndex = ReadonlyMap<string, VerifyTask>;

/** Runs `pass` until it stops growing `size`; a pass that changes nothing ends it, and `bound` caps the passes. */
function untilStable(
  size: () => number,
  pass: () => void,
  bound: number
): void {
  for (let round = 0; round <= bound; round++) {
    const before = size();
    pass();
    if (size() === before) return;
  }
}

export function verifyStages(tasks: readonly VerifyTask[]) {
  const byId: TaskIndex = new Map(tasks.map((task) => [task.taskId, task]));
  const users = usersOf(tasks);
  const prerequisites = prerequisiteIds(
    tasks,
    byId,
    users,
    uncachedDependents(tasks)
  );
  const local = uncachedTaskGroups(tasks, prerequisites);
  const consumers = consumerIds(tasks, byId, prerequisites, local);
  for (const id of prerequisites)
    if (consumers.has(id)) throw new Error(`Cyclic Verification stages: ${id}`);
  return {
    prerequisites: tasks.filter((task) => prerequisites.has(task.taskId)),
    verifications: tasks.filter(
      (task) => !prerequisites.has(task.taskId) && !consumers.has(task.taskId)
    ),
    consumers: tasks.filter((task) => consumers.has(task.taskId)),
  };
}

function usersOf(tasks: readonly VerifyTask[]): ReadonlyMap<string, number> {
  const users = new Map<string, number>();
  for (const task of tasks)
    for (const id of task.dependencies) users.set(id, (users.get(id) ?? 0) + 1);
  return users;
}

function prerequisiteIds(
  tasks: readonly VerifyTask[],
  byId: TaskIndex,
  users: ReadonlyMap<string, number>,
  untransferable: ReadonlySet<string>
): Set<string> {
  const prerequisites = new Set<string>();
  untilStable(
    () => prerequisites.size,
    () => {
      for (const task of tasks) {
        if (untransferable.has(task.taskId)) continue;
        if (isPrerequisiteRoot(task, byId, users, prerequisites))
          include(task.taskId, byId, prerequisites);
      }
    },
    tasks.length
  );
  return prerequisites;
}

function isPrerequisiteRoot(
  task: VerifyTask,
  byId: TaskIndex,
  users: ReadonlyMap<string, number>,
  prerequisites: ReadonlySet<string>
): boolean {
  const ready = (id: string) => isReady(id, byId, users, prerequisites);
  const sharedSource =
    task.cacheable !== false &&
    (users.get(task.taskId) ?? 0) > 1 &&
    task.dependencies.every((id) => ready(id));
  return (
    (task.taskId.endsWith('#build') || sharedSource) &&
    transferable(task.taskId, byId)
  );
}

/** Adds `seed` and every dependency reachable from it that is a known task. */
function include(
  seed: string,
  byId: TaskIndex,
  prerequisites: Set<string>
): void {
  const pending = [seed];
  for (const id of pending) {
    if (prerequisites.has(id) || !byId.has(id)) continue;
    prerequisites.add(id);
    pending.push(...present(byId.get(id), 'byId.get(id)').dependencies);
  }
}

function isSettled(
  id: string,
  byId: TaskIndex,
  prerequisites: ReadonlySet<string>
): boolean {
  return !byId.has(id) || prerequisites.has(id) || id.endsWith('#build');
}

/** Whether every task reachable from `id` is a single-user, cacheable task visited once. */
function isReady(
  id: string,
  byId: TaskIndex,
  users: ReadonlyMap<string, number>,
  prerequisites: ReadonlySet<string>
): boolean {
  const seen = new Set<string>();
  const pending = [id];
  for (const current of pending) {
    if (isSettled(current, byId, prerequisites)) continue;
    const task = present(byId.get(current), 'byId.get(id)');
    if (
      seen.has(current) ||
      users.get(current) !== 1 ||
      task.cacheable === false
    )
      return false;
    seen.add(current);
    pending.push(...task.dependencies);
  }
  return true;
}

function consumerIds(
  tasks: readonly VerifyTask[],
  byId: TaskIndex,
  prerequisites: ReadonlySet<string>,
  local: ReadonlySet<string>
): Set<string> {
  const consumers = new Set<string>();
  for (const task of tasks)
    if (isMultiSourceConsumer(task, byId, prerequisites, local))
      consumers.add(task.taskId);
  untilStable(
    () => consumers.size,
    () => consumerPass(tasks, byId, local, consumers),
    tasks.length
  );
  return consumers;
}

function isMultiSourceConsumer(
  task: VerifyTask,
  byId: TaskIndex,
  prerequisites: ReadonlySet<string>,
  local: ReadonlySet<string>
): boolean {
  if (prerequisites.has(task.taskId) || local.has(task.taskId)) return false;
  const open = task.dependencies.filter(
    (id) => byId.has(id) && !prerequisites.has(id)
  );
  return open.length > 1;
}

function consumerPass(
  tasks: readonly VerifyTask[],
  byId: TaskIndex,
  local: ReadonlySet<string>,
  consumers: Set<string>
): void {
  for (const task of tasks) {
    if (
      !local.has(task.taskId) &&
      task.dependencies.some((id) => consumers.has(id))
    )
      consumers.add(task.taskId);
    if (consumers.has(task.taskId))
      addUntransferableDependencies(task, byId, consumers);
  }
}

function addUntransferableDependencies(
  task: VerifyTask,
  byId: TaskIndex,
  consumers: Set<string>
): void {
  for (const id of task.dependencies)
    if (byId.has(id) && !transferable(id, byId)) consumers.add(id);
}

export function transferable(
  id: string,
  tasks: ReadonlyMap<string, VerifyTask>,
  seen = new Set<string>()
): boolean {
  const pending = [id];
  for (const current of pending) {
    if (seen.has(current)) continue;
    seen.add(current);
    const task = tasks.get(current);
    if (task === undefined) continue;
    if (task.cacheable === false) return false;
    pending.push(...task.dependencies);
  }
  return true;
}
