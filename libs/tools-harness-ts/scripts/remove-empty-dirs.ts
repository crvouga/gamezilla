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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function clearIgnoredJunk(dir: string): void {
  for (const name of listEntries(dir)) {
    if (!IGNORE_ENTRIES.has(name)) continue;
    const path = join(dir, name);
    try {
      unlinkSync(path);
    } catch (error) {
      process.stderr.write(
        `could not remove ${slashPath(relative(REPO_ROOT, path))}: ${errorMessage(error)}\n`
      );
    }
  }
}

function subdirectories(dir: string): string[] {
  return listEntries(dir)
    .filter((name) => !IGNORE_ENTRIES.has(name) && !SKIP_NAMES.has(name))
    .map((name) => join(dir, name))
    .filter((path) => isDirectory(path) && !isIgnoredDir(path));
}

const MAX_DIRECTORIES = 200_000;

// Pre-order: every directory is listed before its descendants.
function collectDirectories(root: string): string[] {
  const stack = subdirectories(root).reverse();
  const ordered: string[] = [];
  for (let visited = 0; visited < MAX_DIRECTORIES; visited++) {
    const dir = stack.pop();
    if (dir === undefined) return ordered;
    ordered.push(dir);
    stack.push(...subdirectories(dir).reverse());
  }
  if (stack.length > 0)
    throw new Error(`more than ${MAX_DIRECTORIES} directories under ${root}`);
  return ordered;
}

function removeIfEmpty(dir: string): void {
  clearIgnoredJunk(dir);
  if (listEntries(dir).length > 0) return;
  try {
    rmdirSync(dir);
    process.stdout.write(
      `removed empty dir ${slashPath(relative(REPO_ROOT, dir))}\n`
    );
  } catch (error) {
    process.stderr.write(
      `could not remove empty dir ${slashPath(relative(REPO_ROOT, dir))}: ${errorMessage(error)}\n`
    );
  }
}

// Reversing the pre-order listing removes every descendant before its parent.
function pruneEmpty(root: string): void {
  for (const dir of collectDirectories(root).reverse()) removeIfEmpty(dir);
}

pruneEmpty(REPO_ROOT);
