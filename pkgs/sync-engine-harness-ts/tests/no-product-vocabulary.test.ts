import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const PKG_ROOT = join(import.meta.dir, '..');

const SCAN_DIRS = [
  '../sync-engine-client-ts/src',
  '../sync-engine-server-ts/src',
  '../sync-engine-shared-ts/src',
] as const;
const SCAN_FILES = ['../sync-engine-server-ts/README.md'] as const;

const DENY: readonly { readonly re: RegExp; readonly label: string }[] = [
  { re: /\bspaces_users\b/, label: 'spaces_users' },
  { re: /\bspaces_open_sessions\b/, label: 'spaces_open_sessions' },
  { re: /\bensureProfile\b/, label: 'ensureProfile' },
  { re: /\bfriends_friendships\b/, label: 'friends_friendships' },
  { re: /\bfriendship\b/i, label: 'friendship' },
  { re: /\busername\b/i, label: 'username' },
  { re: /\bhost_member_id\b/, label: 'host_member_id' },
  { re: /\bhost_account_id\b/, label: 'host_account_id' },
  { re: /\bspaceId\b/, label: 'spaceId' },
  { re: /\bspace_id\b/, label: 'space_id' },
  { re: /\bspaces\b/i, label: 'spaces' },
  { re: /\bnotes\b/i, label: 'notes' },
  { re: /\bfolders\b/i, label: 'folders' },
  { re: /\bchess\b/i, label: 'chess' },
  { re: /\bpuzzle\b/i, label: 'puzzle' },
  { re: /['"`]profile['"`]/, label: 'profile-table' },
  { re: /\bFROM profile\b/i, label: 'FROM profile' },
  { re: /\bINTO profile\b/i, label: 'INTO profile' },
];

const SKIP_LINE = /\.(?:harness\.)?(?:pbt\.)?test\.tsx?/;

const WALK_LIMIT = 200_000;
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'example-app']);
const SOURCE_FILE = /\.(ts|tsx|md)$/;

function isDirectory(path: string): boolean {
  return statSync(path).isDirectory();
}

function childPaths(path: string): string[] {
  if (!isDirectory(path)) return [];
  return readdirSync(path)
    .filter(
      (name) => !(SKIPPED_DIRS.has(name) && isDirectory(join(path, name)))
    )
    .map((name) => join(path, name));
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  const pending = [dir];
  for (let visited = 0; visited < WALK_LIMIT; visited++) {
    const path = pending.pop();
    if (path === undefined) return out;
    if (isDirectory(path)) pending.push(...childPaths(path).reverse());
    else if (SOURCE_FILE.test(path)) out.push(path);
  }
  if (pending.length === 0) return out;
  throw new Error(
    `walkFiles: ${dir} holds more than ${String(WALK_LIMIT)} entries`
  );
}

function scanFile(path: string): string[] {
  const rel = slashPath(relative(PKG_ROOT, path));
  const hits: string[] = [];
  const lines = readFileSync(path, 'utf8').split('\n');
  for (const [index, line] of lines.entries()) {
    if (SKIP_LINE.test(line)) continue;
    for (const { re, label } of DENY) {
      if (re.test(line)) {
        hits.push(
          `${rel}:${index + 1} [${label}] ${line.trim().slice(0, 120)}`
        );
      }
    }
  }
  return hits;
}

describe('no product vocabulary in sync-engine runtime', () => {
  test('runtime + docs stay domain-agnostic', () => {
    const files: string[] = [];
    for (const dir of SCAN_DIRS) {
      files.push(...walkFiles(join(PKG_ROOT, dir)));
    }
    for (const file of SCAN_FILES) {
      files.push(join(PKG_ROOT, file));
    }
    const hits = files.flatMap(scanFile);
    expect(hits).toEqual([]);
  });
});
