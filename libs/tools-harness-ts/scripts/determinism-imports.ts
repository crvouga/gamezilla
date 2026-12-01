import { posix } from 'node:path';
import { type PathConditions, resolveExports } from 'resolve-pkg-maps';
import { type Capability, PROPAGATING } from './determinism-catalog';
import type { ImportedCapabilities, PolicyFile } from './determinism-policy';
import { parseMarker } from './determinism-policy';
import { sourceImports } from './source-imports';

export type WorkspaceEntry = {
  readonly dir: string;
  readonly exports: PathConditions | null | undefined;
  readonly wallModules?: Readonly<Record<string, string>> | undefined;
};

type Options = {
  readonly pkgDir: string;
  readonly workspace: ReadonlyMap<string, WorkspaceEntry>;
  readonly read: (repoPath: string) => string | undefined;
};

const CONDITIONS: readonly (readonly string[])[] = [
  ['bun', 'node', 'import'],
  ['types', 'browser', 'import'],
  [],
];
const EXTENSIONS = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '/index.ts',
  '/index.tsx',
];

function firstReadable(
  candidates: readonly string[],
  read: Options['read']
): string | undefined {
  for (const candidate of candidates) {
    for (const extension of EXTENSIONS) {
      const path = `${candidate}${extension}`;
      if (/\.[cm]?[jt]sx?$/.test(path) && read(path) !== undefined) return path;
    }
  }
  return undefined;
}

function exportTargets(entry: WorkspaceEntry, subpath: string): string[] {
  if (entry.exports == null) return [];
  for (const conditions of CONDITIONS) {
    try {
      const targets = resolveExports(entry.exports, subpath, [...conditions]);
      if (targets.length > 0)
        return targets.map((target) => posix.join(entry.dir, target));
    } catch {
      continue;
    }
  }
  return [];
}

function workspaceTarget(
  specifier: string,
  options: Options
): string | undefined {
  const [scope, name, ...rest] = specifier.split('/');
  const entry = options.workspace.get(`${scope}/${name}`);
  if (entry === undefined) return undefined;
  return firstReadable(exportTargets(entry, rest.join('/')), options.read);
}

function resolveSpecifier(
  specifier: string,
  from: string,
  options: Options
): string | undefined {
  if (specifier.startsWith('.'))
    return firstReadable(
      [posix.join(options.pkgDir, posix.dirname(from), specifier)],
      options.read
    );
  return specifier.startsWith('@')
    ? workspaceTarget(specifier, options)
    : undefined;
}

function isListedWallModule(
  target: string,
  workspace: ReadonlyMap<string, WorkspaceEntry>
): boolean {
  for (const entry of workspace.values()) {
    if (target.startsWith(`${entry.dir}/`))
      return (
        entry.wallModules?.[target.slice(entry.dir.length + 1)] !== undefined
      );
  }
  return false;
}

export function importedWallCapabilities(
  options: Options
): (file: PolicyFile) => readonly ImportedCapabilities[] {
  const cache = new Map<string, readonly Capability[]>();
  const declaredBy = (target: string): readonly Capability[] => {
    const known = cache.get(target);
    if (known !== undefined) return known;
    const capabilities = isListedWallModule(target, options.workspace)
      ? (parseMarker(options.read(target) ?? '')?.capabilities ?? []).filter(
          (capability) => PROPAGATING.has(capability)
        )
      : [];
    cache.set(target, capabilities);
    return capabilities;
  };
  return (file) =>
    sourceImports(file.text, file.path)
      .filter((reference) => !reference.typeOnly)
      .flatMap(({ specifier }) => {
        const target = resolveSpecifier(specifier, file.path, options);
        const capabilities = target === undefined ? [] : declaredBy(target);
        return capabilities.length === 0 ? [] : [{ specifier, capabilities }];
      });
}
