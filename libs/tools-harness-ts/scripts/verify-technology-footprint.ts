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
const MANIFEST_SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
] as const;
const TOFU_SOURCE = /source\s*=\s*"([a-z0-9-]+\/[a-z0-9-]+)"/g;
const WORKER_TABLE = /^\[\[?([a-z_]+)[\].]/gm;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
  const parsed: unknown = Bun.TOML.parse(read('mise.toml'));
  const tools = isRecord(parsed) ? parsed['tools'] : undefined;
  return isRecord(tools) ? Object.keys(tools) : [];
}

function captures(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]]
  );
}

function workflowFiles(files: readonly string[]) {
  return files
    .filter((file) => /^\.github\/(?:workflows|actions)\/.*\.ya?ml$/.test(file))
    .map((path) => ({ path, text: read(path) }));
}

function tofuSources(files: readonly string[]): string[] {
  const sources = new Set(
    files
      .filter((file) => file.endsWith('.tf'))
      .flatMap((file) => captures(read(file), TOFU_SOURCE))
  );
  return [...sources].sort();
}

function workerTables(files: readonly string[]) {
  return files
    .filter((file) => /(?:^|\/)wrangler\.toml$/.test(file))
    .flatMap((path) =>
      captures(read(path), WORKER_TABLE).map((table) => ({ path, table }))
    );
}

function dependencyNames(manifest: unknown): string[] {
  if (!isRecord(manifest)) return [];
  return MANIFEST_SECTIONS.flatMap((section) => {
    const dependencies = manifest[section];
    return isRecord(dependencies) ? Object.keys(dependencies) : [];
  });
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
    .map((dir) => ({
      dir,
      names: dependencyNames(JSON.parse(read(`${dir}/package.json`))),
    }));
}

function directoryBytes(directory: string): number {
  const pending = [directory];
  let total = 0;
  for (const current of pending) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) pending.push(path);
      else if (entry.isFile()) total += lstatSync(path).size;
    }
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

function reasonsOf(value: unknown, key: string): Record<string, string> {
  if (!isRecord(value))
    throw new Error(`${POLICY_FILE}: ${key} must be an object of reasons`);
  const reasons: Record<string, string> = {};
  for (const [name, reason] of Object.entries(value)) {
    if (typeof reason !== 'string')
      throw new Error(`${POLICY_FILE}: ${key}["${name}"] must be a reason`);
    reasons[name] = reason;
  }
  return reasons;
}

function footprintPolicy(value: unknown): FootprintPolicy {
  const limits = isRecord(value) ? value['limits'] : undefined;
  if (!isRecord(value) || !isRecord(limits))
    throw new Error(`${POLICY_FILE}: must declare a limits object`);
  const megabytes = limits['installedPackageMegabytes'];
  if (typeof megabytes !== 'number')
    throw new Error(
      `${POLICY_FILE}: limits.installedPackageMegabytes must be a number`
    );
  return {
    limits: { installedPackageMegabytes: megabytes },
    sourceExceptions: reasonsOf(value['sourceExceptions'], 'sourceExceptions'),
    tools: reasonsOf(value['tools'], 'tools'),
    databaseClients: reasonsOf(value['databaseClients'], 'databaseClients'),
    tofuProviders: reasonsOf(value['tofuProviders'], 'tofuProviders'),
    workerBindings: reasonsOf(value['workerBindings'], 'workerBindings'),
    heavyPackages: reasonsOf(value['heavyPackages'], 'heavyPackages'),
  };
}

if (import.meta.main) {
  const policy = footprintPolicy(JSON.parse(read(POLICY_FILE)));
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
  process.stdout.write(
    `technology footprint: ${String(facts.files.length)} files, ${String(facts.miseTools.length)} tools, ${String(facts.tofuSources.length)} providers, ${facts.installedMegabytes === null ? 'installed sizes not measured' : `${String(facts.installedMegabytes.size)} installed packages measured`}\n`
  );
}
