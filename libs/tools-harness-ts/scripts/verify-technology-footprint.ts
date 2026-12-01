#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type FootprintFacts,
  type FootprintPolicy,
  footprintViolations,
  staleExceptions,
} from './technology-footprint';

const ROOT = join(import.meta.dirname, '../../..');
const POLICY_FILE = 'libs/tools-harness-ts/technology-footprint.json';
const TIERS = ['apps', 'libs', 'pkgs'] as const;

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function trackedFiles(): string[] {
  const listed = spawnSync('git', ['ls-files', '-z'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (listed.status !== 0) throw new Error(listed.stderr);
  return listed.stdout
    .split('\0')
    .filter((file) => existsSync(join(ROOT, file)));
}

function miseTools(): string[] {
  const parsed = Bun.TOML.parse(read('mise.toml')) as {
    tools?: Record<string, unknown>;
  };
  return Object.keys(parsed.tools ?? {});
}

function workflowFiles(files: readonly string[]) {
  return files
    .filter((file) => /^\.github\/(?:workflows|actions)\/.*\.ya?ml$/.test(file))
    .map((path) => ({ path, text: read(path) }));
}

function tofuSources(files: readonly string[]): string[] {
  const sources = new Set<string>();
  for (const file of files.filter((f) => f.endsWith('.tf')))
    for (const match of read(file).matchAll(
      /source\s*=\s*"([a-z0-9-]+\/[a-z0-9-]+)"/g
    ))
      sources.add(match[1] as string);
  return [...sources].sort();
}

function workerTables(files: readonly string[]) {
  return files
    .filter((file) => /(?:^|\/)wrangler\.toml$/.test(file))
    .flatMap((path) =>
      [...read(path).matchAll(/^\[\[?([a-z_]+)[\].]/gm)].map((match) => ({
        path,
        table: match[1] as string,
      }))
    );
}

function declaredDependencies() {
  const manifests = [
    '.',
    ...TIERS.flatMap((tier) =>
      readdirSync(join(ROOT, tier)).map((entry) => `${tier}/${entry}`)
    ),
  ];
  return manifests
    .filter((dir) => existsSync(join(ROOT, dir, 'package.json')))
    .map((dir) => {
      const manifest = JSON.parse(read(`${dir}/package.json`)) as Record<
        string,
        Record<string, string> | undefined
      >;
      return {
        dir,
        names: [
          'dependencies',
          'devDependencies',
          'optionalDependencies',
        ].flatMap((section) => Object.keys(manifest[section] ?? {})),
      };
    });
}

function directoryBytes(directory: string): number {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) total += directoryBytes(path);
    else if (entry.isFile()) total += lstatSync(path).size;
  }
  return total;
}

const INSTALLED_ENTRY = /^((?:@[^+@]+\+)?[^@+]+)@/;

export function installedMegabytes(root = ROOT): Map<string, number> | null {
  const store = join(root, 'node_modules/.bun');
  if (!existsSync(store)) return null;
  const sizes = new Map<string, number>();
  for (const entry of readdirSync(store)) {
    const name = INSTALLED_ENTRY.exec(entry)?.[1]?.replace('+', '/');
    if (name === undefined) continue;
    const megabytes = directoryBytes(join(store, entry)) / 1024 ** 2;
    sizes.set(name, Math.max(sizes.get(name) ?? 0, megabytes));
  }
  return sizes;
}

function gatherFacts(): FootprintFacts {
  const files = trackedFiles();
  return {
    files,
    miseTools: miseTools(),
    workflows: workflowFiles(files),
    tofuSources: tofuSources(files),
    workerTables: workerTables(files),
    dependencies: declaredDependencies(),
    installedMegabytes: installedMegabytes(),
  };
}

if (import.meta.main) {
  const policy = JSON.parse(read(POLICY_FILE)) as FootprintPolicy;
  const facts = gatherFacts();
  const violations = [
    ...footprintViolations(facts, policy),
    ...staleExceptions(facts, policy),
  ];
  if (violations.length > 0) {
    console.error(
      `technology footprint (docs/ARCHITECTURE_CHECKS.md#technology-footprint):\n\n${violations.join('\n')}`
    );
    process.exit(1);
  }
  console.log(
    `technology footprint: ${String(facts.files.length)} files, ${String(facts.miseTools.length)} tools, ${String(facts.tofuSources.length)} providers, ${facts.installedMegabytes === null ? 'installed sizes not measured' : `${String(facts.installedMegabytes.size)} installed packages measured`}`
  );
}
