// @io-wall-ok filesystem

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Manifest = {
  readonly dependencies?: Readonly<Record<string, string>> | undefined;
  readonly devDependencies?: Readonly<Record<string, string>> | undefined;
  readonly scripts?: Readonly<Record<string, string>> | undefined;
};

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringMapOf(
  value: unknown,
  key: string
): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isObject(value))
    throw new TypeError(`package.json ${key} must be an object`);
  const entries = Object.entries(value);
  if (
    !entries.every(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
    throw new TypeError(`package.json ${key} must map names to strings`);
  return Object.fromEntries(entries);
}

function manifestOf(value: unknown): Manifest {
  if (!isObject(value))
    throw new TypeError('package.json must be a JSON object');
  return {
    dependencies: stringMapOf(
      'dependencies' in value ? value.dependencies : undefined,
      'dependencies'
    ),
    devDependencies: stringMapOf(
      'devDependencies' in value ? value.devDependencies : undefined,
      'devDependencies'
    ),
    scripts: stringMapOf(
      'scripts' in value ? value.scripts : undefined,
      'scripts'
    ),
  };
}

const WORKSPACE_SCOPE = /^@(apps|libs|pkgs)\//;
const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|mts|cts|json|jsonc|toml|html|css)$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function unusedWorkspaceDependencies(
  pkgDir: string,
  files: readonly string[]
): readonly string[] {
  const manifest = manifestOf(
    JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
  );
  const texts = [JSON.stringify(manifest.scripts ?? {})];
  for (const file of files) {
    if (file === 'package.json' || !TEXT_FILE.test(file)) continue;
    texts.push(readFileSync(join(pkgDir, file), 'utf8'));
  }
  const corpus = texts.join('\n');
  const declared = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ].filter((name) => WORKSPACE_SCOPE.test(name));
  return declared.filter(
    (name) => !new RegExp(`${escapeRegExp(name)}['"\`/]`).test(corpus)
  );
}
