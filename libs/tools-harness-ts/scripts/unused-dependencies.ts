// @io-wall-ok filesystem

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Manifest = {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly scripts?: Record<string, string>;
};

const WORKSPACE_SCOPE = /^@(apps|libs|pkgs)\//;
const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|mts|cts|json|jsonc|toml|html|css)$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function unusedWorkspaceDependencies(
  pkgDir: string,
  files: readonly string[]
): readonly string[] {
  const manifest = JSON.parse(
    readFileSync(join(pkgDir, 'package.json'), 'utf8')
  ) as Manifest;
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
