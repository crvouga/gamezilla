// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const REPO_ROOT = resolve(import.meta.dir, '../../..');

export function listFiles(
  pathspec: readonly string[]
): readonly string[] | null {
  const result = spawnSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      ...pathspec,
    ],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (result.status !== 0) return null;
  return result.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(REPO_ROOT, path)));
}

export function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

export function readJsonValue(path: string): unknown {
  const value: unknown = JSON.parse(
    readFileSync(join(REPO_ROOT, path), 'utf8')
  );
  return value;
}

export function readChecked<T>(
  path: string,
  check: (value: unknown) => value is T
): T {
  const value = readJsonValue(path);
  if (!check(value))
    throw new Error(`${path} does not have the expected shape`);
  return value;
}

export type SourceText = { readonly path: string; readonly text: string };

export function readSources(
  pkg: string,
  paths: readonly string[]
): SourceText[] {
  return paths.map((path) => ({
    path,
    text: readFileSync(join(REPO_ROOT, pkg, path), 'utf8'),
  }));
}
