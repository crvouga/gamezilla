import type { VerifyTask } from './verify-shards';

function growToFixpoint(
  local: Set<string>,
  pass: () => void,
  bound: number
): void {
  for (let round = 0; round < bound; round++) {
    const before = local.size;
    pass();
    if (local.size === before) return;
  }
}

export function uncachedDependents(tasks: readonly VerifyTask[]): Set<string> {
  const local = new Set(
    tasks.filter((task) => task.cacheable === false).map((task) => task.taskId)
  );
  growToFixpoint(
    local,
    () => {
      for (const task of tasks)
        if (task.dependencies.some((id) => local.has(id)))
          local.add(task.taskId);
    },
    tasks.length + 1
  );
  return local;
}

function absorbTask(
  task: VerifyTask,
  local: Set<string>,
  ids: ReadonlySet<string>
): void {
  if (task.dependencies.some((id) => local.has(id))) local.add(task.taskId);
  if (local.has(task.taskId))
    for (const id of task.dependencies) if (ids.has(id)) local.add(id);
}

export function uncachedTaskGroups(
  tasks: readonly VerifyTask[],
  prerequisites: ReadonlySet<string>
): Set<string> {
  const remaining = tasks.filter((task) => !prerequisites.has(task.taskId));
  const ids = new Set(remaining.map((task) => task.taskId));
  const local = uncachedDependents(remaining);
  growToFixpoint(
    local,
    () => {
      for (const task of remaining) absorbTask(task, local, ids);
    },
    remaining.length + 1
  );
  return local;
}
