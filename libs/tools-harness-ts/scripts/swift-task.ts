#!/usr/bin/env bun
// @io-wall-ok filesystem process platform
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  readPins,
  resolveSwift,
  ToolchainError,
  withToolchain,
} from './native-toolchain';
import { currentHost, hostsOf } from './package-hosts';

type Command = 'tc' | 'test';

function scratchPath(swift: string): string {
  return join(
    '.cache',
    'swiftpm',
    `${process.platform}-${process.arch}-swift-${swift}`
  );
}

export function countTestCases(reports: readonly string[]): number {
  return reports.reduce(
    (total, report) => total + (report.match(/<testcase\b/g)?.length ?? 0),
    0
  );
}

export function spawnInherit(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', env });
    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    process.on('SIGINT', forward);
    process.on('SIGTERM', forward);
    child.on('error', () => resolve(1));
    child.on('close', (code) => {
      process.off('SIGINT', forward);
      process.off('SIGTERM', forward);
      resolve(code ?? 1);
    });
  });
}

function requireHost(dir: string): void {
  const manifest: unknown = JSON.parse(
    readFileSync(join(dir, 'package.json'), 'utf8')
  );
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    Array.isArray(manifest)
  )
    throw new TypeError('package.json must be a JSON object');
  const name = 'name' in manifest ? manifest.name : undefined;
  const platforms = 'platforms' in manifest ? manifest.platforms : undefined;
  const host = currentHost();
  const hosts = hostsOf({ platforms });
  if (host === undefined || !hosts.includes(host))
    throw new ToolchainError(
      `${String(name)} builds for ${JSON.stringify(platforms)}, verified on ${hosts.join(' and ')}; this host is ${process.platform}. Its verdict comes from CI (.github/workflows/verify-pr.yml).`
    );
}

async function main(command: Command): Promise<number> {
  const dir = process.cwd();
  requireHost(dir);
  const pins = readPins();
  const swift = resolveSwift(pins);
  const scratch = scratchPath(pins.swift);
  const xunit = join(scratch, 'xunit.xml');
  const reports = [xunit, join(scratch, 'xunit-swift-testing.xml')];
  for (const file of reports) rmSync(file, { force: true });
  const status = await spawnInherit(
    swift.command,
    [
      ...swift.prefix,
      ...(command === 'tc'
        ? ['build', '--build-tests']
        : ['test', '--xunit-output', xunit]),
      '--scratch-path',
      scratch,
      '--disable-automatic-resolution',
    ],
    swift.env
  );
  if (status !== 0 || command !== 'test') return status;
  const ran = countTestCases(
    reports.filter(existsSync).map((file) => readFileSync(file, 'utf8'))
  );
  if (ran > 0) return 0;
  console.error(
    'swift-task: `swift test` passed without running a test — add tests, or drop the `test` script'
  );
  return 1;
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command !== 'tc' && command !== 'test') {
    console.error('usage: swift-task.ts tc|test');
    process.exit(1);
  }
  await withToolchain('swift-task', () => main(command));
}
