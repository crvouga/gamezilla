import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { jsonArrayField, jsonField, requiredString } from './json-fields';

const ROOT = join(import.meta.dirname, '../../..');
const LIB = 'pkgs/clock-shared-swift';
const APP = 'apps/product-client-swift';

function writeFixtureFile(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function writeRootFiles(root: string): void {
  const write = (path: string, text: string) =>
    writeFixtureFile(root, path, text);
  write('.gitignore', 'node_modules/\n.turbo/\n');
  write(
    'package.json',
    JSON.stringify({
      name: 'fixture',
      private: true,
      packageManager: `bun@${Bun.version}`,
      workspaces: ['apps/*', 'libs/*', 'pkgs/*'],
      scripts: { 'task:tokens:generate': 'bun tokens.ts' },
    })
  );
  write(
    'libs/tools-harness-ts/package.json',
    JSON.stringify({
      name: '@libs/tools-harness-ts',
      private: true,
      scripts: {
        'generate:brand-artifacts': 'bun brand.ts',
        'generate:identity': 'bun identity.ts',
      },
    })
  );
  write(
    'pkgs/ui-root-shared-ts/package.json',
    JSON.stringify({ name: '@pkgs/ui-root-shared-ts', private: true })
  );
  write(
    'libs/tools-harness-ts/turbo.json',
    readFileSync(join(ROOT, 'libs/tools-harness-ts/turbo.json'), 'utf8')
  );
  write('turbo.json', readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
  write('mise.toml', readFileSync(join(ROOT, 'mise.toml'), 'utf8'));
  write('tsconfig.base.json', '{}\n');
  write('turbo-host-key.json', '{"platform":"darwin","arch":"arm64"}\n');
}

function copyToolchainScripts(root: string): void {
  for (const script of [
    'native-toolchain.ts',
    'package-hosts.ts',
    'swift-task.ts',
    'xcode-task.ts',
  ])
    cpSync(
      join(ROOT, 'libs/tools-harness-ts/scripts', script),
      join(root, 'libs/tools-harness-ts/scripts', script),
      { recursive: true }
    );
}

function writeNativeFiles(root: string): void {
  const write = (path: string, text: string) =>
    writeFixtureFile(root, path, text);
  for (const dir of [LIB, APP]) {
    write(
      `${dir}/package.json`,
      readFileSync(join(ROOT, dir, 'package.json'), 'utf8')
    );
    write(
      `${dir}/turbo.json`,
      readFileSync(join(ROOT, dir, 'turbo.json'), 'utf8')
    );
  }
  write(`${LIB}/Package.swift`, '// swift-tools-version: 6.0\n');
  write(`${LIB}/src/clock.swift`, 'public struct Clock {}\n');
  write(`${LIB}/tests/clock-tests.swift`, 'import Testing\n');
  write(`${APP}/src/app.swift`, 'import SwiftUI\n');
  write(
    'pkgs/other-shared-ts/package.json',
    JSON.stringify({
      name: '@pkgs/other-shared-ts',
      private: true,
      scripts: { test: 'bun test tests' },
    })
  );
  write('pkgs/other-shared-ts/src/value.ts', 'export const value = 1;\n');
  write(
    'pkgs/assert-root-shared-ts/package.json',
    JSON.stringify({
      name: '@pkgs/assert-root-shared-ts',
      private: true,
      scripts: { test: 'bun test tests' },
    })
  );
  write(
    'pkgs/assert-root-shared-ts/src/present.ts',
    'export const present = 1;\n'
  );
}

function commitFixture(root: string): void {
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync(
    'git',
    ['-c', 'user.email=f@x', '-c', 'user.name=f', 'commit', '-qm', 'fixture'],
    { cwd: root }
  );
  execFileSync('bun', ['install', '--silent'], { cwd: root });
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'native-cache-keys-'));
  writeRootFiles(root);
  copyToolchainScripts(root);
  writeNativeFiles(root);
  commitFixture(root);
  return root;
}

function hashes(root: string): Map<string, string> {
  // regression: native-cache-fixture-remote-lookups
  const json = execFileSync(
    join(ROOT, 'node_modules/.bin/turbo'),
    [
      'run',
      'tc',
      'test',
      '--filter=./apps/*',
      '--filter=./pkgs/*',
      '--dry=json',
      '--framework-inference=false',
      '--cache=local:rw',
      '--no-daemon',
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, TURBO_TELEMETRY_DISABLED: '1' },
    }
  );
  const plan: unknown = JSON.parse(json);
  return new Map(
    present(jsonArrayField(plan, 'tasks'), 'turbo dry-run tasks')
      .filter((task) => jsonField(task, 'command') !== '<NONEXISTENT>')
      .map((task): [string, string] => [
        requiredString(task, 'taskId'),
        requiredString(task, 'hash'),
      ])
  );
}

function changed(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>
): readonly string[] {
  return [...after.keys()]
    .filter((id) => before.get(id) !== after.get(id))
    .sort();
}

// regression: native-cache-key-remote-lookup
test('a native library change reruns its app, a test change does not, and other packages stay cached', () => {
  const root = fixture();
  try {
    const base = hashes(root);
    expect(base.has('@apps/product-client-swift#test')).toBe(true);
    expect(base.has('@pkgs/other-shared-ts#test')).toBe(true);

    writeFileSync(
      join(root, LIB, 'src/clock.swift'),
      'public struct Clock { }\n'
    );
    const source = hashes(root);
    expect(changed(base, source)).toEqual([
      '@apps/product-client-swift#test',
      '@pkgs/clock-shared-swift#tc',
      '@pkgs/clock-shared-swift#test',
    ]);

    writeFileSync(
      join(root, LIB, 'tests/clock-tests.swift'),
      'import Testing\n\n'
    );
    expect(changed(source, hashes(root))).toEqual([
      '@pkgs/clock-shared-swift#tc',
      '@pkgs/clock-shared-swift#test',
    ]);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

test('a native verdict never answers for another host or toolchain', () => {
  const root = fixture();
  try {
    const native = [
      '@apps/product-client-swift#test',
      '@pkgs/clock-shared-swift#tc',
      '@pkgs/clock-shared-swift#test',
    ];
    const base = hashes(root);
    writeFileSync(
      join(root, 'turbo-host-key.json'),
      '{"platform":"linux","arch":"x64"}\n'
    );
    const host = hashes(root);
    expect(changed(base, host)).toEqual(native);
    const mise = readFileSync(join(root, 'mise.toml'), 'utf8');
    writeFileSync(
      join(root, 'mise.toml'),
      mise.replace(/xcode_version = "[^"]+"/, 'xcode_version = "0.0"')
    );
    expect(changed(host, hashes(root))).toEqual(expect.arrayContaining(native));
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
