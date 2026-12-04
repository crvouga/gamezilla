// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSyntheticFeatureSource } from '@pkgs/gherkin-shared-ts/tags';
import { isLiveObjectiveSource } from '@pkgs/openslo-shared-ts/live';
import { SPEC_GLOBS } from './spec-verify-kinds';

export type SpecManifest = {
  specDomains?: string[] | undefined;
  specParts?: number | undefined;
  stackSerial?: boolean | undefined;
};

function stringListOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return undefined;
    strings.push(entry);
  }
  return strings;
}

function manifestOf(text: string): SpecManifest {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) return {};
  return {
    specDomains: stringListOf(
      'specDomains' in parsed ? parsed.specDomains : undefined
    ),
    specParts:
      'specParts' in parsed && typeof parsed.specParts === 'number'
        ? parsed.specParts
        : undefined,
    stackSerial:
      'stackSerial' in parsed && typeof parsed.stackSerial === 'boolean'
        ? parsed.stackSerial
        : undefined,
  };
}

export function specWorkers(
  env: NodeJS.ProcessEnv,
  manifest: SpecManifest,
  parallelism: number
): number {
  return env['HARNESS_MODE']?.trim() === 'stack' &&
    manifest.stackSerial === true
    ? 1
    : parallelism;
}

export function packageSpecManifest(packageDir: string): SpecManifest {
  if (!existsSync(join(packageDir, 'package.json'))) return {};
  return manifestOf(readFileSync(join(packageDir, 'package.json'), 'utf8'));
}

export function packageSpecDomains(packageDir: string): readonly string[] {
  return packageSpecManifest(packageDir).specDomains ?? [];
}

export function packageSpecs(packageDir: string, root: string): string[] {
  return packageSpecDomains(packageDir).flatMap((domain) => {
    const dir = join(root, 'specs', domain);
    if (!existsSync(dir)) return [];
    return [
      ...new Set(
        SPEC_GLOBS.flatMap((glob) => [
          ...new Bun.Glob(glob).scanSync({ cwd: dir }),
        ])
      ),
    ]
      .sort()
      .filter((file) => file !== 'events.qnt')
      .map((file) => join(dir, file))
      .filter(keepsSpec);
  });
}

function keepsSpec(path: string): boolean {
  if (path.endsWith('.feature'))
    return !isSyntheticFeatureSource(readFileSync(path, 'utf8'));
  if (path.endsWith('.openslo.yaml'))
    return !isLiveObjectiveSource(readFileSync(path, 'utf8'));
  return true;
}
