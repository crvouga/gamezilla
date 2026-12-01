#!/usr/bin/env bun
// @io-wall-ok filesystem process

import { readdirSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const REPO_ROOT = join(import.meta.dirname, '../../..');

const SKIP_NAMES = new Set([
  '.git',
  '.agents',
  '.vscode',
  'node_modules',
  '.turbo',
  '.wrangler',
  'dist',
  'web-build',
  'coverage',
  'test-results',
  'blob-report',
  'check',
  'verify',
  '.observability',
  'ios',
  'android',
]);

function listIgnoredDirs(): Set<string> {
  const result = Bun.spawnSync(
    [
      'git',
      'ls-files',
      '--others',
      '--ignored',
      '--exclude-standard',
      '--directory',
    ],
    { cwd: REPO_ROOT, stdout: 'pipe', stderr: 'pipe' }
  );
  if (result.exitCode !== 0) {
    throw new Error(`git ls-files failed: ${result.stderr.toString().trim()}`);
  }
  return new Set(
    result.stdout
      .toString()
      .split('\n')
      .filter((line) => line.endsWith('/'))
  );
}

const IGNORED_DIRS = listIgnoredDirs();

function isIgnoredDir(path: string): boolean {
  const rel = slashPath(relative(REPO_ROOT, path));
  return IGNORED_DIRS.has(`${rel}/`);
}

const IGNORE_ENTRIES = new Set(['.DS_Store', 'Thumbs.db']);

function listEntries(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function clearIgnoredJunk(dir: string): void {
  for (const name of listEntries(dir)) {
    if (!IGNORE_ENTRIES.has(name)) continue;
    const path = join(dir, name);
    try {
      unlinkSync(path);
    } catch {}
  }
}

function pruneEmpty(dir: string, isRoot: boolean): void {
  for (const name of listEntries(dir)) {
    if (IGNORE_ENTRIES.has(name) || SKIP_NAMES.has(name)) continue;
    const path = join(dir, name);
    if (isDirectory(path) && !isIgnoredDir(path)) {
      pruneEmpty(path, false);
    }
  }

  if (isRoot) return;

  clearIgnoredJunk(dir);
  const remaining = listEntries(dir);
  if (remaining.length > 0) return;

  try {
    rmdirSync(dir);
    process.stdout.write(
      `removed empty dir ${slashPath(relative(REPO_ROOT, dir))}\n`
    );
  } catch {}
}

pruneEmpty(REPO_ROOT, true);
