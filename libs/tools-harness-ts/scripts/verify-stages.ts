import type { VerifyTask } from './verify-shards';
import {
  uncachedDependents,
  uncachedTaskGroups,
} from './verify-uncached-tasks';

export function verifyStages(tasks: readonly VerifyTask[]) {
  const byId = new Map(tasks.map((task) => [task.taskId, task]));
  const prerequisites = new Set<string>();
  const untransferable = uncachedDependents(tasks);
  function include(id: string): void {
    if (prerequisites.has(id) || !byId.has(id)) return;
    prerequisites.add(id);
    for (const dep of byId.get(id)!.dependencies) include(dep);
  }
  const users = new Map<string, number>();
  for (const task of tasks)
    for (const id of task.dependencies) users.set(id, (users.get(id) ?? 0) + 1);
  const ready = (id: string, seen = new Set<string>()): boolean => {
    if (!byId.has(id) || prerequisites.has(id) || id.endsWith('#build'))
      return true;
    const task = byId.get(id)!;
    if (seen.has(id) || users.get(id) !== 1 || task.cacheable === false)
      return false;
    seen.add(id);
    return task.dependencies.every((dep) => ready(dep, seen));
  };
  for (let size = -1; size !== prerequisites.size; ) {
    size = prerequisites.size;
    for (const task of tasks) {
      if (untransferable.has(task.taskId)) continue;
      const sharedSource =
        task.cacheable !== false &&
        (users.get(task.taskId) ?? 0) > 1 &&
        task.dependencies.every((id) => ready(id));
      if (
        (task.taskId.endsWith('#build') || sharedSource) &&
        transferable(task.taskId, byId)
      )
        include(task.taskId);
    }
  }
  const local = uncachedTaskGroups(tasks, prerequisites);
  const consumers = new Set<string>();
  for (const task of tasks)
    if (
      !prerequisites.has(task.taskId) &&
      !local.has(task.taskId) &&
      task.dependencies.filter((id) => byId.has(id) && !prerequisites.has(id))
        .length > 1
    )
      consumers.add(task.taskId);
  for (let size = -1; size !== consumers.size; ) {
    size = consumers.size;
    for (const task of tasks) {
      if (
        !local.has(task.taskId) &&
        task.dependencies.some((id) => consumers.has(id))
      )
        consumers.add(task.taskId);
      if (consumers.has(task.taskId))
        for (const id of task.dependencies)
          if (byId.has(id) && !transferable(id, byId)) consumers.add(id);
    }
  }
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

export function transferable(
  id: string,
  tasks: ReadonlyMap<string, VerifyTask>,
  seen = new Set<string>()
): boolean {
  if (seen.has(id)) return true;
  seen.add(id);
  const task = tasks.get(id);
  return (
    task === undefined ||
    (task.cacheable !== false &&
      task.dependencies.every((dependency) =>
        transferable(dependency, tasks, seen)
      ))
  );
}
