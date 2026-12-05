#!/usr/bin/env bun
// @io-wall-ok filesystem process environment platform
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  jsonObjectFromText,
  optionalNumber,
  optionalString,
  requiredString,
} from './json-shape';
import {
  readPins,
  resolveDeveloperDir,
  resolveSimulator,
  resolveSwift,
  ToolchainError,
  withToolchain,
} from './native-toolchain';
import { currentHost } from './package-hosts';
import { spawnInherit } from './swift-task';

type Command = 'build' | 'test';

type TestSummary = {
  readonly result?: string | undefined;
  readonly totalTestCount?: number | undefined;
  readonly passedTests?: number | undefined;
  readonly failedTests?: number | undefined;
};

type TestArgs = {
  readonly common: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  readonly scheme: string;
  readonly developerDir: string;
  readonly pins: ReturnType<typeof readPins>;
};

function parseTestSummary(text: string): TestSummary {
  const summary = jsonObjectFromText(text, 'xcresulttool test summary');
  return {
    result: optionalString(summary['result'], 'test summary result'),
    totalTestCount: optionalNumber(
      summary['totalTestCount'],
      'test summary totalTestCount'
    ),
    passedTests: optionalNumber(
      summary['passedTests'],
      'test summary passedTests'
    ),
    failedTests: optionalNumber(
      summary['failedTests'],
      'test summary failedTests'
    ),
  };
}

export function summaryProblem(summary: TestSummary): string | null {
  if ((summary.failedTests ?? 0) > 0)
    return `${summary.failedTests} test(s) failed`;
  if ((summary.passedTests ?? 0) === 0) return 'no test ran';
  if (summary.result !== 'Passed') return `the result is ${summary.result}`;
  return null;
}

function project(dir: string): string {
  const projects = readdirSync(dir).filter((entry) =>
    entry.endsWith('.xcodeproj')
  );
  if (projects.length !== 1)
    throw new ToolchainError(
      `an Xcode app package holds exactly one .xcodeproj; ${dir} has ${projects.length}`
    );
  return present(projects[0], 'projects[0]');
}

function xcrun(
  args: readonly string[],
  env: NodeJS.ProcessEnv
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync('xcrun', args, { encoding: 'utf8', env });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

async function main(command: Command): Promise<number> {
  const dir = process.cwd();
  const manifest = jsonObjectFromText(
    readFileSync(join(dir, 'package.json'), 'utf8'),
    'package.json'
  );
  const pins = readPins();
  if (currentHost() !== 'macos')
    throw new ToolchainError(
      `${requiredString(manifest['name'], 'package.json name')} is an Apple app: building it needs macOS with Xcode ${pins.xcode}, and this host is ${process.platform}. Nothing was verified here, and CI does not check it: verify it with \`bun verify\` on a Mac (libs/tools-harness-ts/scripts/xcode-task.ts).`
    );
  const developerDir = resolveDeveloperDir(pins);
  resolveSwift(pins);
  const env = { ...process.env, DEVELOPER_DIR: developerDir };
  const xcodeproj = project(dir);
  const scheme = xcodeproj.replace(/\.xcodeproj$/, '');
  const common = [
    '-project',
    xcodeproj,
    '-scheme',
    scheme,
    '-configuration',
    'Debug',
    '-derivedDataPath',
    join('.cache', 'derived-data', `xcode-${pins.xcode}-${command}`),
    '-clonedSourcePackagesDirPath',
    join('.cache', 'source-packages'),
    '-disableAutomaticPackageResolution',
    '-quiet',
    'COMPILER_INDEX_STORE_ENABLE=NO',
  ];
  if (command === 'build')
    return spawnInherit(
      'xcodebuild',
      ['build', ...common, '-destination', 'generic/platform=iOS Simulator'],
      env
    );
  return test({ common, env, scheme, developerDir, pins });
}

async function test(args: TestArgs): Promise<number> {
  const { runtime, deviceType } = resolveSimulator(
    args.developerDir,
    args.pins
  );
  const udid = createSimulator(args, deviceType, runtime);
  const results = join('.cache', 'test-results', `${args.scheme}.xcresult`);
  removeTree(results);
  const release = () => {
    xcrun(['simctl', 'shutdown', udid], args.env);
    xcrun(['simctl', 'delete', udid], args.env);
  };
  process.once('exit', release);
  try {
    const status = await spawnInherit(
      'xcodebuild',
      [
        'test',
        ...args.common,
        '-destination',
        `id=${udid}`,
        '-resultBundlePath',
        results,
      ],
      args.env
    );
    if (status !== 0) return status;
    return reportTestSummary(args, results);
  } finally {
    release();
    process.off('exit', release);
  }
}

function createSimulator(
  args: TestArgs,
  deviceType: string,
  runtime: string
): string {
  const created = xcrun(
    [
      'simctl',
      'create',
      `${args.scheme}-verify-${process.pid}`,
      deviceType,
      runtime,
    ],
    args.env
  );
  if (created.status !== 0)
    throw new ToolchainError(`cannot create a simulator:\n${created.stderr}`);
  return created.stdout.trim();
}

function reportTestSummary(
  args: Pick<TestArgs, 'env' | 'pins'>,
  results: string
): number {
  const summary = xcrun(
    ['xcresulttool', 'get', 'test-results', 'summary', '--path', results],
    args.env
  );
  if (summary.status !== 0)
    throw new ToolchainError(`cannot read ${results}:\n${summary.stderr}`);
  const parsed = parseTestSummary(summary.stdout);
  const problem = summaryProblem(parsed);
  if (problem !== null) {
    console.error(`xcode-task: ${problem} (${results})`);
    return 1;
  }
  process.stdout.write(
    `xcode-task: ${parsed.passedTests} test(s) passed on ${args.pins.simulatorDevice}, iOS ${args.pins.simulatorRuntime}\n`
  );
  return 0;
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command !== 'build' && command !== 'test') {
    console.error('usage: xcode-task.ts build|test');
    process.exit(1);
  }
  await withToolchain('xcode-task', () => main(command));
}
