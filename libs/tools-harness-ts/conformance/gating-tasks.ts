export type TurboTasks = Readonly<
  Record<string, { readonly dependsOn?: readonly string[] }>
>;

export type PackageScripts = ReadonlyMap<string, ReadonlySet<string>>;

function configOf(tasks: TurboTasks, id: string): readonly string[] {
  const own = tasks[id]?.dependsOn;
  if (own !== undefined) return own;
  const hash = id.indexOf('#');
  return hash > 0 ? (tasks[id.slice(hash + 1)]?.dependsOn ?? []) : [];
}

function expand(
  dep: string,
  owner: string,
  scripts: PackageScripts
): readonly string[] {
  if (dep.includes('#')) return [dep];
  const across = dep.startsWith('^') || owner === '//';
  const name = dep.startsWith('^') ? dep.slice(1) : dep;
  if (!across) return [`${owner}#${name}`];
  const out = [name];
  for (const [pkg, names] of scripts) {
    if (names.has(name)) out.push(`${pkg}#${name}`);
  }
  return out;
}

const MAX_TASK_EXPANSIONS = 100_000;

type Frontier = { readonly seen: Set<string>; readonly queue: string[] };

function enqueueDependencies(
  id: string,
  tasks: TurboTasks,
  scripts: PackageScripts,
  frontier: Frontier
): void {
  const hash = id.indexOf('#');
  if (hash <= 0) return;
  for (const dep of configOf(tasks, id)) {
    for (const next of expand(dep, id.slice(0, hash), scripts)) {
      if (frontier.seen.has(next)) continue;
      frontier.seen.add(next);
      frontier.queue.push(next);
    }
  }
}

export function reachableTasks(
  tasks: TurboTasks,
  scripts: PackageScripts,
  root: string
): ReadonlySet<string> {
  const frontier: Frontier = { seen: new Set<string>([root]), queue: [root] };
  for (let expansion = 0; expansion < MAX_TASK_EXPANSIONS; expansion++) {
    const id = frontier.queue.pop();
    if (id === undefined) return frontier.seen;
    enqueueDependencies(id, tasks, scripts, frontier);
  }
  throw new RangeError(
    `reachableTasks expanded more than ${MAX_TASK_EXPANSIONS} tasks from ${root}`
  );
}

export function reachableVerifyTasks(
  tasks: TurboTasks,
  scripts: PackageScripts,
  roots: readonly string[]
): ReadonlySet<string> {
  const reached = new Set<string>();
  for (const root of roots) {
    if (root.includes('#')) {
      for (const task of reachableTasks(tasks, scripts, root))
        reached.add(task);
      continue;
    }
    reached.add(root);
    for (const [pkg, names] of scripts) {
      if (!names.has(root)) continue;
      for (const task of reachableTasks(tasks, scripts, `${pkg}#${root}`))
        reached.add(task);
    }
  }
  return reached;
}
