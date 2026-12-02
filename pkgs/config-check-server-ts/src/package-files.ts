// @io-wall-ok filesystem process

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { PackageKind } from './package-kind';
import { packageKind } from './package-kind';

export type PackageManifest = {
  readonly name?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly exports?: unknown;
};

export type CheckedPackage = {
  readonly root: string;
  readonly dir: string;
  readonly kind: PackageKind;
  readonly manifest: PackageManifest;
  readonly files: readonly string[];
};

// Every step towards the filesystem root removes at least one character from
// a path no longer than the platform path limit, so no real path needs more.
const MAX_PATH_DEPTH = 4096;

function isWorkspaceRoot(dir: string): boolean {
  const manifest = join(dir, 'package.json');
  return existsSync(manifest) && 'workspaces' in readJson(manifest);
}

export function findRepoRoot(from: string): string {
  let dir = resolve(from);
  for (let depth = 0; depth < MAX_PATH_DEPTH; depth++) {
    if (isWorkspaceRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`no workspace root above ${from}`);
}

function readJson(path: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error(`${path} is not a JSON object`);
  return { ...parsed };
}

function listFiles(root: string, dir: string): readonly string[] {
  const result = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', dir],
    { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  if (result.status !== 0)
    throw new Error(`git ls-files failed for ${dir}: ${result.stderr}`);
  return result.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(root, path)))
    .map((path) => path.slice(dir.length + 1));
}

export function readCheckedPackage(cwd: string): CheckedPackage {
  const root = findRepoRoot(cwd);
  const dir = slashPath(relative(root, resolve(cwd)));
  const kind = packageKind(dir);
  if (kind === undefined)
    throw new Error(
      `${dir === '' ? '(repository root)' : dir} is not a package under apps/, libs/ or pkgs/`
    );
  return {
    root,
    dir,
    kind,
    manifest: readJson(join(root, dir, 'package.json')),
    files: listFiles(root, dir),
  };
}

export function readPackageFile(pkg: CheckedPackage, path: string): string {
  return readFileSync(join(pkg.root, pkg.dir, path), 'utf8');
}
