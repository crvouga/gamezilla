// @io-wall-ok filesystem
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './spec-constants';

const TIERS = ['apps', 'libs', 'pkgs'] as const;

export type Manifest = {
  readonly name?: string | undefined;
  readonly specDomains?: readonly string[] | undefined;
  readonly liveDomains?: readonly string[] | undefined;
  readonly specParts?: number | undefined;
  readonly modelParts?: number | undefined;
  readonly proofParts?: number | undefined;
  readonly proofGroups?: readonly string[] | undefined;
  readonly phaseParts?: Readonly<Record<string, number>> | undefined;
  readonly scripts?: Readonly<Record<string, string>> | undefined;
};

type TurboTaskInputs = { readonly inputs?: readonly string[] };

export function packageDirs(): readonly string[] {
  const out: string[] = [];
  for (const tier of TIERS) {
    const tierDir = join(REPO_ROOT, tier);
    if (!existsSync(tierDir)) continue;
    for (const entry of readdirSync(tierDir, { withFileTypes: true })) {
      if (
        entry.isDirectory() &&
        existsSync(join(tierDir, entry.name, 'package.json'))
      ) {
        out.push(`${tier}/${entry.name}`);
      }
    }
  }
  return out.sort();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown, where: string): string {
  if (typeof value === 'string') return value;
  throw new TypeError(`${where} must be a string`);
}

function countOf(value: unknown, where: string): number {
  if (typeof value === 'number') return value;
  throw new TypeError(`${where} must be a number`);
}

function textsOf(value: unknown, where: string): string[] {
  if (!Array.isArray(value))
    throw new TypeError(`${where} must be an array of strings`);
  const items: unknown[] = value;
  return items.map((item) => textOf(item, where));
}

function textMapOf(value: unknown, where: string): Record<string, string> {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]): [string, string] => [
      key,
      textOf(item, `${where}.${key}`),
    ])
  );
}

function countMapOf(value: unknown, where: string): Record<string, number> {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]): [string, number] => [
      key,
      countOf(item, `${where}.${key}`),
    ])
  );
}

function fieldOf<T>(
  record: Record<string, unknown>,
  key: string,
  parse: (value: unknown, where: string) => T
): T | undefined {
  const value = record[key];
  return value === undefined ? undefined : parse(value, key);
}

function parseManifest(dir: string, value: unknown): Manifest {
  if (!isRecord(value))
    throw new TypeError(`${dir}/package.json must be a JSON object`);
  return {
    name: fieldOf(value, 'name', textOf),
    specDomains: fieldOf(value, 'specDomains', textsOf),
    liveDomains: fieldOf(value, 'liveDomains', textsOf),
    specParts: fieldOf(value, 'specParts', countOf),
    modelParts: fieldOf(value, 'modelParts', countOf),
    proofParts: fieldOf(value, 'proofParts', countOf),
    proofGroups: fieldOf(value, 'proofGroups', textsOf),
    phaseParts: fieldOf(value, 'phaseParts', countMapOf),
    scripts: fieldOf(value, 'scripts', textMapOf),
  };
}

export function readManifest(dir: string): Manifest {
  return parseManifest(
    dir,
    JSON.parse(readFileSync(join(REPO_ROOT, dir, 'package.json'), 'utf8'))
  );
}

export function packageNames(dirs: readonly string[]): Map<string, string> {
  const byName = new Map<string, string>();
  for (const dir of dirs) {
    const manifest = readManifest(dir);
    if (manifest.name !== undefined) byName.set(manifest.name, dir);
  }
  return byName;
}

type TurboTasks = Readonly<Record<string, TurboTaskInputs>>;

function turboTaskOf(value: unknown, where: string): TurboTaskInputs {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  const inputs = fieldOf(value, 'inputs', textsOf);
  return inputs === undefined ? {} : { inputs };
}

export function turboTasks(dir: string): TurboTasks {
  const turbo = join(REPO_ROOT, dir, 'turbo.json');
  if (!existsSync(turbo)) return {};
  const parsed: unknown = JSON.parse(readFileSync(turbo, 'utf8'));
  const tasks = isRecord(parsed) ? parsed['tasks'] : undefined;
  if (!isRecord(tasks)) return {};
  return Object.fromEntries(
    Object.entries(tasks).map(([name, task]): [string, TurboTaskInputs] => [
      name,
      turboTaskOf(task, `${dir}/turbo.json tasks.${name}`),
    ])
  );
}
