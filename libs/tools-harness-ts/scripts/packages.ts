// @io-wall-ok filesystem
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { jsonField, jsonRecordField, jsonString } from './json-fields';

export const WORKSPACE_ROOTS = ['apps', 'libs', 'pkgs'] as const;

export type Tier = (typeof WORKSPACE_ROOTS)[number];

export type PackagePlan = {
  readonly name: string;
  readonly tier: Tier;
  readonly dir: string;
  readonly coverageRoot: string;
  readonly commands: readonly string[];
};

type Manifest = {
  readonly name: string | undefined;
  readonly testScript: string | undefined;
};

const BUN_TEST_SEGMENT = /(?:^|\s)bun test(?:\s|$)/;

const SOURCE_EXCLUDED = [
  /\.d\.[cm]?ts$/,
  /\.test\.[cm]?tsx?$/,
  /\.spec\.[cm]?tsx?$/,
  /\.bench\.[cm]?tsx?$/,
];

const WALK_SKIP = new Set([
  'node_modules',
  'dist',
  '.turbo',
  '.cache',
  '__snapshots__',
]);

export function splitScriptSegments(script: string): string[] {
  return script
    .split('&&')
    .map((segment) => segment.trim())
    .filter((segment) => segment !== '');
}

function manifestFrom(value: unknown): Manifest {
  return {
    name: jsonString(jsonField(value, 'name')),
    testScript: jsonString(jsonRecordField(value, 'scripts')?.['test']),
  };
}

function readManifest(path: string): Manifest | undefined {
  try {
    return manifestFrom(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return undefined;
  }
}

function directoryEntries(path: string): string[] {
  try {
    return readdirSync(path).sort();
  } catch {
    return [];
  }
}

export function listPackagePlans(repoRoot: string): PackagePlan[] {
  const plans: PackagePlan[] = [];
  for (const tier of WORKSPACE_ROOTS) {
    const tierRoot = join(repoRoot, tier);
    for (const entry of directoryEntries(tierRoot)) {
      const dir = join(tierRoot, entry);
      if (!statSync(dir).isDirectory()) continue;
      const manifest = readManifest(join(dir, 'package.json'));
      const script = manifest?.testScript;
      if (script === undefined) continue;
      plans.push({
        name: manifest?.name ?? `${tier}/${entry}`,
        tier,
        dir,
        coverageRoot: join(repoRoot, '.cache', 'coverage', `${tier}__${entry}`),
        commands: splitScriptSegments(script).filter((segment) =>
          BUN_TEST_SEGMENT.test(segment)
        ),
      });
    }
  }
  return plans;
}

const MAX_SOURCE_DIRECTORIES = 100_000;

function isListedSource(entry: string): boolean {
  return (
    /\.[cm]?tsx?$/.test(entry) &&
    !SOURCE_EXCLUDED.some((pattern) => pattern.test(entry))
  );
}

function collectDirectoryEntries(
  directory: string,
  pending: string[],
  files: string[]
): void {
  for (const entry of directoryEntries(directory)) {
    if (WALK_SKIP.has(entry)) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) pending.push(path);
    else if (isListedSource(entry)) files.push(path);
  }
}

export function listSourceFiles(packageDir: string): string[] {
  const files: string[] = [];
  const pending = [join(packageDir, 'src')];
  for (let visited = 0; visited < MAX_SOURCE_DIRECTORIES; visited++) {
    const current = pending.pop();
    if (current === undefined) break;
    collectDirectoryEntries(current, pending, files);
  }
  if (pending.length > 0)
    throw new RangeError(
      `source tree exceeds ${MAX_SOURCE_DIRECTORIES} directories`
    );
  return files.sort();
}
