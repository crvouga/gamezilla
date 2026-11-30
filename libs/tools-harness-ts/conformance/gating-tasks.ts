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

export function reachableTasks(
  tasks: TurboTasks,
  scripts: PackageScripts,
  root: string
): ReadonlySet<string> {
  const seen = new Set<string>([root]);
  const queue: string[] = [root];
  while (queue.length > 0) {
    const id = queue.pop() as string;
    const hash = id.indexOf('#');
    if (hash <= 0) continue;
    for (const dep of configOf(tasks, id)) {
      for (const next of expand(dep, id.slice(0, hash), scripts)) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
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
