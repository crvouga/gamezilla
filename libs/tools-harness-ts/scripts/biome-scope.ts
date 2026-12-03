export type WorkspacePackage = {
  readonly dir: string;
  readonly deps: readonly string[];
};

export function dependencyClosure(
  packages: ReadonlyMap<string, WorkspacePackage>,
  dir: string
): ReadonlySet<string> {
  const byDir = new Map([...packages.values()].map((p) => [p.dir, p]));
  const seen = new Set<string>([dir]);
  const queue = [...(byDir.get(dir)?.deps ?? [])];
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    const pkg = packages.get(name);
    if (pkg === undefined || seen.has(pkg.dir)) continue;
    seen.add(pkg.dir);
    queue.push(...pkg.deps);
  }
  return seen;
}

type BiomeConfig = {
  readonly files?: { readonly includes?: readonly string[] };
  readonly [key: string]: unknown;
};

export function scopedBiomeConfig(
  root: BiomeConfig,
  allDirs: readonly string[],
  keep: ReadonlySet<string>
): BiomeConfig {
  const ignored = allDirs
    .filter((dir) => !keep.has(dir))
    .sort()
    .map((dir) => `!!${dir}`);
  return {
    ...root,
    files: {
      ...root.files,
      includes: [...(root.files?.includes ?? ['**']), ...ignored],
    },
  };
}

export function workspaceDeps(manifest: {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
}): readonly string[] {
  return Object.entries({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  })
    .filter(([, version]) => version.startsWith('workspace:'))
    .map(([name]) => name);
}
