// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { Plugin } from 'vite';
import { walkDepthFirst } from './depth-first.ts';

const CONDITIONS = ['browser', 'import', 'default'] as const;

type ExportTarget = unknown;

type PackageManifest = {
  readonly exports?: Readonly<Record<string, ExportTarget>> | undefined;
};

export type WorkspaceResolverOptions = {
  readonly repoRoot: string;
  readonly scopes: Readonly<Record<string, string>>;
};

const manifestCache = new Map<string, PackageManifest | null>();

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function toPackageManifest(raw: unknown): PackageManifest {
  if (!isRecord(raw)) return {};
  const exports = raw['exports'];
  return isRecord(exports) ? { exports } : {};
}

function readManifest(dir: string): PackageManifest | null {
  const cached = manifestCache.get(dir);
  if (cached !== undefined) return cached;
  const file = resolve(dir, 'package.json');
  const manifest = existsSync(file)
    ? toPackageManifest(parseManifestJson(readFileSync(file, 'utf8')))
    : null;
  manifestCache.set(dir, manifest);
  return manifest;
}

function parseManifestJson(text: string): unknown {
  const parsed: unknown = JSON.parse(text);
  return parsed;
}

function targetCandidates(target: ExportTarget): readonly string[] {
  const candidates: string[] = [];
  walkDepthFirst([target], (node) => {
    if (typeof node === 'string') {
      candidates.push(node);
      return [];
    }
    if (isStringList(node)) {
      candidates.push(...node);
      return [];
    }
    if (!isRecord(node)) return [];
    return CONDITIONS.map((key) => node[key]).filter(
      (child) => child !== undefined
    );
  });
  return candidates;
}

export function expandExportTargets(
  exportsMap: Readonly<Record<string, ExportTarget>>,
  subpath: string
): readonly string[] {
  const exact = exportsMap[subpath];
  if (exact !== undefined) return targetCandidates(exact);
  const patterns = Object.entries(exportsMap).sort(
    ([a], [b]) => b.indexOf('*') - a.indexOf('*') || b.length - a.length
  );
  for (const [pattern, target] of patterns) {
    const star = pattern.indexOf('*');
    if (star === -1) continue;
    const head = pattern.slice(0, star);
    const tail = pattern.slice(star + 1);
    if (
      subpath.length < head.length + tail.length ||
      !subpath.startsWith(head) ||
      !subpath.endsWith(tail)
    ) {
      continue;
    }
    const wildcard = subpath.slice(head.length, subpath.length - tail.length);
    return targetCandidates(target).map((t) => t.replaceAll('*', wildcard));
  }
  return [];
}

export function workspaceExportsResolver(
  options: WorkspaceResolverOptions
): Plugin {
  const scopePattern = new RegExp(
    `^(${Object.keys(options.scopes)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|')})/([^/]+)(/.*)?$`
  );
  const resolvedCache = new Map<string, string | null>();
  return {
    name: 'workspace-exports-resolver',
    enforce: 'pre',
    watchChange(_id, change) {
      if (change.event !== 'update') {
        resolvedCache.clear();
        manifestCache.clear();
      }
    },
    resolveId(source) {
      const cached = resolvedCache.get(source);
      if (cached !== undefined) return cached;
      const match = scopePattern.exec(source);
      if (match === null) return null;
      const [, scope = '', name = '', rest = ''] = match;
      const tier = options.scopes[scope];
      if (tier === undefined) return null;
      const dir = resolve(options.repoRoot, tier, name);
      const manifest = readManifest(dir);
      if (manifest?.exports === undefined) {
        resolvedCache.set(source, null);
        return null;
      }
      const subpath = rest === '' ? '.' : `.${rest}`;
      for (const target of expandExportTargets(manifest.exports, subpath)) {
        const abs = resolve(dir, target);
        if (existsSync(abs)) {
          const hit = slashPath(abs);
          resolvedCache.set(source, hit);
          return hit;
        }
      }
      resolvedCache.set(source, null);
      return null;
    },
  };
}

export const DEFAULT_WORKSPACE_SCOPES: Readonly<Record<string, string>> = {
  '@pkgs': 'pkgs',
  '@libs': 'libs',
  '@apps': 'apps',
  '@product': 'product',
};
