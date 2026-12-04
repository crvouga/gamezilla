// @io-wall-ok filesystem process
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { type PathConditions, resolveExports } from 'resolve-pkg-maps';
import { isJsonRecord, jsonField } from './json-fields';
import type { WorkspaceExports } from './private-package-imports';
import {
  cycleGroups,
  type FileImports,
  packageImportEdges,
  REPO_ROOT,
  workspaceImports,
} from './workspace-package-import-graph';

type PackageRef = {
  dir: string;
  name: string;
  manifest: WorkspaceExports;
};

function isPathConditions(value: unknown): value is PathConditions {
  return (
    typeof value === 'string' || Array.isArray(value) || isJsonRecord(value)
  );
}

function readManifest(dir: string): WorkspaceExports {
  const manifest: unknown = JSON.parse(
    readFileSync(join(dir, 'package.json'), 'utf8')
  );
  const exports = jsonField(manifest, 'exports');
  return isPathConditions(exports) ? { exports } : {};
}

function localTarget(
  specifier: string,
  importer: string,
  pkg: PackageRef
): string | undefined {
  try {
    if (specifier.startsWith('.'))
      return Bun.resolveSync(specifier, dirname(importer));
    if (pkg.manifest.exports) {
      const paths = resolveExports(
        pkg.manifest.exports,
        specifier.slice(pkg.name.length + 1),
        ['bun', 'node', 'import']
      );
      return paths
        .map((path) => join(pkg.dir, path))
        .find((path) => existsSync(path));
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isOwnSpecifier(specifier: string, owner: string): boolean {
  return (
    specifier.startsWith('.') ||
    specifier === owner ||
    specifier.startsWith(owner + '/')
  );
}

function moduleTarget(
  root: string,
  file: string,
  specifier: string,
  pkg: PackageRef
): string | undefined {
  const path = localTarget(specifier, join(root, file), pkg);
  return path === undefined ? undefined : slashPath(relative(root, path));
}

function packageModuleEdges(root: string, owner: string, imports: FileImports) {
  const edges = new Map<string, string[]>();
  const unresolved = new Set<string>();
  if (imports.size === 0) return { edges, unresolved };
  const dir = join(root, owner.slice(1));
  const pkg: PackageRef = {
    name: owner,
    dir,
    manifest: readManifest(dir),
  };
  for (const [file, references] of imports) {
    const targets = new Set<string>();
    for (const specifier of references) {
      if (!isOwnSpecifier(specifier, owner)) continue;
      const target = moduleTarget(root, file, specifier, pkg);
      if (target === undefined) unresolved.add(`${file} -> ${specifier}`);
      if (target !== undefined && imports.has(target)) targets.add(target);
    }
    edges.set(file, [...targets]);
  }
  return { edges, unresolved };
}

export function verifyRuntimeCycles(root: string): string {
  const workspace = workspaceImports(root, 'all');
  const packages = packageImportEdges(workspace);
  const packageCycles = cycleGroups(packages);
  const moduleCycles: string[][] = [];
  const missing: string[] = [];
  let files = 0;
  let edges = 0;
  for (const [owner, imports] of workspace) {
    const { edges: graph, unresolved } = packageModuleEdges(
      root,
      owner,
      imports
    );
    missing.push(...unresolved);
    files += graph.size;
    for (const targets of graph.values()) edges += targets.length;
    moduleCycles.push(...cycleGroups(graph));
  }
  const summary = [
    `${packages.size} workspace packages, ${packageCycles.length} package cycle groups`,
    `${files} tracked modules, ${edges} intra-package edges, ${moduleCycles.length} module cycle groups`,
    `${missing.length} unresolved relative or self-package references`,
    ...missing,
  ].join('\n');
  if (packageCycles.length || moduleCycles.length) {
    const groups = [...packageCycles, ...moduleCycles].map((group) =>
      group.join(', ')
    );
    throw new Error(
      [
        summary,
        'Remove a circular runtime import between these members:',
        ...groups,
      ].join('\n')
    );
  }
  return summary;
}

if (import.meta.main)
  process.stdout.write(`${verifyRuntimeCycles(REPO_ROOT)}\n`);
