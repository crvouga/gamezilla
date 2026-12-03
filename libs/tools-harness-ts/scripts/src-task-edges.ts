#!/usr/bin/env bun
// @io-wall-ok filesystem
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { isProductionSource } from './production-source';

export type SrcPackage = {
  readonly name: string;
  readonly dir: string;
  readonly declared: ReadonlySet<string>;
  readonly imported: ReadonlySet<string>;
};

export function srcDependsOn(
  pkg: SrcPackage,
  workspace: ReadonlySet<string>
): readonly string[] | undefined {
  const declared = [...pkg.declared].filter((name) => workspace.has(name));
  const seen = declared.filter((name) => pkg.imported.has(name));
  if (seen.length === declared.length) return undefined;
  return seen.sort().map((name) => `${name}#src`);
}

export type TurboConfig = {
  $schema?: string;
  extends?: string[];
  tasks?: Record<string, { dependsOn?: string[]; [key: string]: unknown }>;
  [key: string]: unknown;
};

const SCHEMA = 'https://v2-11-3.turborepo.dev/schema.json';

export function withSrcDependsOn(
  config: TurboConfig | undefined,
  edges: readonly string[] | undefined
): TurboConfig | undefined {
  if (edges === undefined) {
    if (config?.tasks?.['src']?.dependsOn === undefined) return config;
    const { dependsOn: _removed, ...rest } = config.tasks['src'];
    const tasks = { ...config.tasks };
    if (Object.keys(rest).length === 0) delete tasks['src'];
    else tasks['src'] = rest;
    const next = { ...config, tasks };
    const kept = Object.keys(next).filter(
      (key) => key !== '$schema' && key !== 'extends' && key !== 'tasks'
    );
    return Object.keys(tasks).length === 0 && kept.length === 0
      ? undefined
      : next;
  }
  const base: TurboConfig = config ?? { $schema: SCHEMA, extends: ['//'] };
  const tasks = { ...base.tasks };
  tasks['src'] = { ...tasks['src'], dependsOn: [...edges] };
  return { ...base, tasks };
}

const ROOT = join(import.meta.dirname, '../../..');
const TIERS = ['apps', 'libs', 'pkgs'] as const;
const NAMED_WORKSPACE_PACKAGE =
  /['"](@(?:apps|libs|pkgs)\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g;

export function productionFilesUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const files: string[] = [];
  const directories = [directory];
  for (const current of directories)
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const file = join(current, entry.name);
      if (entry.isDirectory()) {
        if (isProductionSource(`${file}/`)) directories.push(file);
      } else if (entry.isFile() && isProductionSource(file)) files.push(file);
    }
  return files;
}

function exportTargets(exports: unknown): string[] {
  if (typeof exports === 'string') return [exports];
  if (Array.isArray(exports)) return exports.flatMap(exportTargets);
  if (typeof exports === 'object' && exports !== null)
    return Object.values(exports).flatMap(exportTargets);
  return [];
}

export function visibleDirectories(exports: unknown): string[] {
  const directories = new Set(['src']);
  for (const target of exportTargets(exports)) {
    const directory = /^\.\/([^/*]+)\//.exec(target)?.[1];
    if (
      directory !== undefined &&
      !directory.startsWith('.') &&
      directory !== 'node_modules'
    )
      directories.add(directory);
  }
  return [...directories];
}

function importedBySource(dir: string, exports: unknown): Set<string> {
  const names = new Set<string>();
  for (const visible of visibleDirectories(exports))
    for (const file of productionFilesUnder(join(ROOT, dir, visible)))
      for (const [, name] of readFileSync(file, 'utf8').matchAll(
        NAMED_WORKSPACE_PACKAGE
      ))
        names.add(name!);
  return names;
}

export function readWorkspace(root = ROOT): SrcPackage[] {
  const packages: SrcPackage[] = [];
  for (const tier of TIERS)
    for (const entry of readdirSync(join(root, tier)).sort()) {
      const file = join(root, tier, entry, 'package.json');
      if (!existsSync(file)) continue;
      const manifest = JSON.parse(readFileSync(file, 'utf8')) as {
        name: string;
        exports?: unknown;
        [section: string]: unknown;
      };
      const keys = (section: string): string[] =>
        Object.keys((manifest[section] as object | undefined) ?? {});
      packages.push({
        name: manifest.name,
        dir: `${tier}/${entry}`,
        declared: new Set(
          [
            'dependencies',
            'devDependencies',
            'optionalDependencies',
            'peerDependencies',
          ].flatMap(keys)
        ),
        imported: importedBySource(`${tier}/${entry}`, manifest.exports),
      });
    }
  return packages;
}

export type Drift = {
  readonly dir: string;
  readonly expected: readonly string[] | undefined;
  readonly actual: readonly string[] | undefined;
};

function turboConfigPath(dir: string): string {
  return join(ROOT, dir, 'turbo.json');
}

function readTurboConfig(dir: string): TurboConfig | undefined {
  const file = turboConfigPath(dir);
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as TurboConfig)
    : undefined;
}

export function srcEdgeDrift(
  packages: readonly SrcPackage[] = readWorkspace()
): Drift[] {
  const workspace = new Set(packages.map((pkg) => pkg.name));
  const drift: Drift[] = [];
  for (const pkg of packages) {
    const expected = srcDependsOn(pkg, workspace);
    const actual = readTurboConfig(pkg.dir)?.tasks?.['src']?.dependsOn;
    if (JSON.stringify(expected) !== JSON.stringify(actual))
      drift.push({ dir: pkg.dir, expected, actual });
  }
  return drift;
}

function writeEdges(dir: string, edges: readonly string[] | undefined): void {
  const next = withSrcDependsOn(readTurboConfig(dir), edges);
  const file = turboConfigPath(dir);
  if (next === undefined) rmSync(file, { force: true });
  else writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
}

export function syncSrcEdges(): number {
  const drift = srcEdgeDrift();
  for (const { dir, expected } of drift) writeEdges(dir, expected);
  return drift.length;
}

if (import.meta.main) {
  console.log(`src task edges: ${syncSrcEdges()} turbo.json files rewritten`);
}
