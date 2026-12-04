// @io-wall-ok filesystem
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrayOf,
  isRecord,
  isString,
  type JsonRecord,
  parseJson,
} from './json-narrow';
import { productionFilesUnder } from './src-task-edges';

export type GraphPackage = {
  readonly name: string;
  readonly dir: string;
  readonly declared: ReadonlySet<string>;
  readonly srcEdges: ReadonlySet<string>;
  readonly taskSrcEdges: ReadonlySet<string>;
  readonly srcFiles: readonly string[];
};

export type Blast = {
  readonly packages: ReadonlySet<string>;
  readonly srcHashes: ReadonlySet<string>;
};

export type Reverse = ReadonlyMap<string, ReadonlySet<string>>;

function reverse(
  packages: readonly GraphPackage[],
  edges: (pkg: GraphPackage) => ReadonlySet<string>
): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const pkg of packages)
    for (const dependency of edges(pkg)) {
      const dependents = result.get(dependency) ?? new Set<string>();
      dependents.add(pkg.name);
      result.set(dependency, dependents);
    }
  return result;
}

export function blastRadii(
  packages: readonly GraphPackage[]
): Map<string, Blast> {
  const declaredBy = reverse(
    packages,
    (pkg) => new Set([...pkg.declared, ...pkg.taskSrcEdges])
  );
  const srcBy = reverse(packages, (pkg) => pkg.srcEdges);
  const result = new Map<string, Blast>();
  for (const { name } of packages) {
    const srcHashes = new Set([name]);
    for (const next of srcHashes)
      for (const dependent of srcBy.get(next) ?? []) srcHashes.add(dependent);
    const rerun = new Set(srcHashes);
    for (const hashed of srcHashes)
      for (const dependent of declaredBy.get(hashed) ?? [])
        rerun.add(dependent);
    result.set(name, { packages: rerun, srcHashes });
  }
  return result;
}

export function srcDependents(
  packages: readonly GraphPackage[],
  name: string
): string[] {
  return packages
    .filter((pkg) => pkg.srcEdges.has(name))
    .map((pkg) => pkg.name)
    .sort();
}

const TIERS = ['apps', 'libs', 'pkgs'] as const;

export function toRepoPath(root: string, file: string): string {
  return file.slice(root.length + 1).replaceAll('\\', '/');
}

type Manifest = {
  name: string;
  [section: string]: unknown;
};

function dependencyNames(section: unknown): string[] {
  return isRecord(section) ? Object.keys(section) : [];
}

function declaredDependencies(manifest: Manifest): string[] {
  return [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ].flatMap((section) => dependencyNames(manifest[section]));
}

function readTurboJson(file: string): JsonRecord {
  return parseJson(readFileSync(file, 'utf8'), isRecord, file);
}

function turboTasks(root: string, dir: string): unknown {
  const file = join(root, dir, 'turbo.json');
  if (!existsSync(file)) return undefined;
  return readTurboJson(file)['tasks'];
}

function taskValue(tasks: unknown, name: string): unknown {
  return isRecord(tasks) ? tasks[name] : undefined;
}

const isStringList = arrayOf(isString);

function dependsOnOf(task: unknown): readonly string[] {
  if (!isRecord(task) || task['dependsOn'] === undefined) return [];
  const dependsOn = task['dependsOn'];
  if (!isStringList(dependsOn)) {
    throw new TypeError('turbo.json dependsOn must be a list of task names');
  }
  return dependsOn;
}

function taskSrcEdges(root: string, dir: string): Set<string> {
  const tasks = turboTasks(root, dir);
  const edges = new Set<string>();
  const visited = new Set(['lint', 'tc', 'test']);
  for (const task of visited)
    for (const edge of dependsOnOf(taskValue(tasks, task))) {
      const external = /^(@[^#]+)#src$/.exec(edge);
      if (external?.[1] !== undefined) edges.add(external[1]);
      else if (!edge.includes('#') && !edge.startsWith('^')) visited.add(edge);
    }
  return edges;
}

function listedSrcEdges(root: string, dir: string): string[] | undefined {
  const file = join(root, dir, 'turbo.json');
  if (!existsSync(file)) return undefined;
  const src = taskValue(readTurboJson(file)['tasks'], 'src');
  if (!isRecord(src) || src['dependsOn'] === undefined) return undefined;
  return dependsOnOf(src).map((edge) => edge.replace(/#src$/, ''));
}

function readManifest(file: string): Manifest {
  const parsed = parseJson(readFileSync(file, 'utf8'), isRecord, file);
  const name = parsed['name'];
  if (typeof name !== 'string') {
    throw new TypeError(`${file} needs a string name`);
  }
  return { ...parsed, name };
}

export function readGraph(root: string): GraphPackage[] {
  const manifests: { dir: string; manifest: Manifest }[] = [];
  for (const tier of TIERS)
    for (const entry of readdirSync(join(root, tier)).sort()) {
      const file = join(root, tier, entry, 'package.json');
      if (existsSync(file))
        manifests.push({
          dir: `${tier}/${entry}`,
          manifest: readManifest(file),
        });
    }
  const names = new Set(manifests.map(({ manifest }) => manifest.name));
  return manifests.map(({ dir, manifest }) => {
    const declared = declaredDependencies(manifest).filter((name) =>
      names.has(name)
    );
    return {
      name: manifest.name,
      dir,
      declared: new Set(declared),
      srcEdges: new Set(listedSrcEdges(root, dir) ?? declared),
      taskSrcEdges: taskSrcEdges(root, dir),
      srcFiles: productionFilesUnder(join(root, dir, 'src'))
        .filter((file) => !file.endsWith('.md'))
        .map((file) => toRepoPath(root, file)),
    };
  });
}
