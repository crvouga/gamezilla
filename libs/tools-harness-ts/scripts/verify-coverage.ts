#!/usr/bin/env bun
// @io-wall-ok clock filesystem process environment platform
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative, sep } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { testConcurrency } from '@pkgs/os-server-ts/test-concurrency';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  batchArguments,
  missingTestPackages,
  testBatches,
} from './bun-test-batches';
import type { CoverageThreshold } from './coverage-thresholds';
import {
  coverageFailures,
  coverageThresholds,
  THRESHOLD_ENV,
} from './coverage-thresholds';
import type { FileCoverage } from './lcov';
import { formatLcov, mergeInto, parseLcov } from './lcov';
import type { PackagePlan } from './packages';
import { listPackagePlans } from './packages';
import type { CoverageSummary, ReportMeta } from './report';
import { formatDuration, renderReport, summarize } from './report';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const ARTIFACT_DIR = join(REPO_ROOT, '.cache', 'coverage');
const ARTIFACT_LABEL = '.cache/coverage';
const DEFAULT_JOBS = 1;
const FAILURE_TAIL_CHARS = 4000;

type Options = {
  readonly filters: readonly string[];
  readonly jobs: number;
  readonly verbose: boolean;
  readonly thresholds: readonly CoverageThreshold[];
};

type RunSpec = {
  readonly plan: PackagePlan;
  readonly directory: string;
  readonly index: number;
  readonly command: string;
};

type RunResult = {
  readonly label: string;
  readonly cwd: string;
  readonly coverageDir: string;
  readonly exitCode: number;
  readonly durationMs: number;
  readonly output: string;
};

type OptionState = {
  filters: string[];
  jobs: number;
  verbose: boolean;
  pending: string | undefined;
  thresholds: Map<string, string>;
};

const VALUE_FLAGS: ReadonlySet<string> = new Set([
  '--jobs',
  '--filter',
  ...[...THRESHOLD_ENV.keys()].map((metric) => `--min-${metric}`),
]);

function applyValue(state: OptionState, flag: string, value: string): void {
  if (flag === '--filter') {
    state.filters.push(value);
    return;
  }
  if (flag !== '--jobs') {
    state.thresholds.set(flag, value);
    return;
  }
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed >= 1) state.jobs = Math.floor(parsed);
}

function applyArg(state: OptionState, arg: string): void {
  if (state.pending !== undefined) {
    applyValue(state, state.pending, arg);
    state.pending = undefined;
    return;
  }
  const separator = arg.indexOf('=');
  const flag = separator === -1 ? arg : arg.slice(0, separator);
  if (flag === '--verbose' || flag === '-v') {
    state.verbose = true;
  } else if (VALUE_FLAGS.has(flag)) {
    if (separator === -1) state.pending = flag;
    else applyValue(state, flag, arg.slice(separator + 1));
  } else if (!arg.startsWith('-') && arg !== '') {
    state.filters.push(arg);
  }
}

export function parseOptions(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {}
): Options {
  const state: OptionState = {
    filters: [],
    jobs: DEFAULT_JOBS,
    verbose: false,
    pending: undefined,
    thresholds: new Map(),
  };
  const workers = env['VERIFY_COVERAGE_JOBS'];
  if (workers === '2' || workers === '3') state.jobs = Number(workers);
  for (const arg of argv) applyArg(state, arg);
  if (state.pending !== undefined) applyValue(state, state.pending, '');
  return {
    filters: state.filters,
    jobs: state.jobs,
    verbose: state.verbose,
    thresholds: coverageThresholds(state.thresholds, env),
  };
}

function matchesFilter(plan: PackagePlan, filters: readonly string[]): boolean {
  if (filters.length === 0) return true;
  return filters.some(
    (filter) =>
      plan.name.includes(filter) || slashPath(plan.dir).includes(filter)
  );
}

function buildSpecs(plans: readonly PackagePlan[]): RunSpec[] {
  const specs: RunSpec[] = [];
  for (const plan of plans) {
    plan.commands.forEach((command, index) => {
      specs.push({
        plan,
        index,
        command,
        directory: slashPath(relative(REPO_ROOT, plan.dir)),
      });
    });
  }
  return specs;
}

export function coverageWorkerEnv(
  env: NodeJS.ProcessEnv,
  cpus: number,
  jobs: number
): NodeJS.ProcessEnv {
  const ceiling = Math.max(1, Math.floor(cpus / jobs));
  return {
    ...env,
    VERIFY_TEST_CONCURRENCY: String(testConcurrency(env, ceiling)),
  };
}

export function scriptShellArgv(
  command: string,
  platform: NodeJS.Platform = process.platform
): readonly string[] {
  return platform === 'win32'
    ? [process.execPath, 'exec', command]
    : ['sh', '-c', command];
}

function checkBatchReports(
  batch: readonly RunSpec[],
  coverageDir: string,
  report: string
): string[] {
  if (!existsSync(join(coverageDir, 'lcov.info')))
    throw new Error('Missing shared coverage report in ' + coverageDir);
  return missingTestPackages(
    batch,
    existsSync(report) ? readFileSync(report, 'utf8') : ''
  );
}

async function runSpec(
  batch: readonly RunSpec[],
  env: NodeJS.ProcessEnv
): Promise<RunResult> {
  const spec = batch[0];
  if (!spec) throw new Error('Empty coverage batch');
  const coverageDir = join(spec.plan.coverageRoot, String(spec.index));
  const report = join(coverageDir, 'tests.xml');
  const flags = [
    '--coverage',
    '--coverage-reporter=lcov',
    '--coverage-dir=' + slashPath(coverageDir),
  ];
  const shared = batch.length > 1;
  const cwd = shared ? REPO_ROOT : spec.plan.dir;
  mkdirSync(coverageDir, { recursive: true });
  const argv = shared
    ? [process.execPath, ...batchArguments(batch, report), ...flags]
    : scriptShellArgv(
        spec.command +
          ' --coverage --coverage-reporter=lcov --coverage-dir=' +
          JSON.stringify(slashPath(coverageDir))
      );
  const startedAt = Date.now();
  const proc = Bun.spawn([...argv], {
    cwd,
    env,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  const exitCode = await proc.exited;
  const missing =
    shared && exitCode === 0
      ? checkBatchReports(batch, coverageDir, report)
      : [];
  return {
    label: batch.map((item) => item.plan.name).join(', '),
    coverageDir,
    cwd,
    exitCode: missing.length ? 1 : exitCode,
    durationMs: Date.now() - startedAt,
    output:
      `${stdout}${stderr}` +
      (missing.length ? 'Missing tests for ' + missing.join(', ') : ''),
  };
}

type DrainContext = {
  readonly queue: RunSpec[][];
  readonly limit: number;
  readonly env: NodeJS.ProcessEnv;
  readonly results: RunResult[];
  readonly onDone: (result: RunResult) => void;
};

async function drainQueue(context: DrainContext): Promise<void> {
  const { queue, limit, env, results, onDone } = context;
  for (let taken = 0; taken < limit; taken++) {
    const spec = queue.shift();
    if (spec === undefined) return;
    const result = await runSpec(spec, env);
    results.push(result);
    onDone(result);
  }
}

const COVERAGE_SECONDS: Readonly<Record<string, number>> = {
  '@pkgs/outbox-formal-harness-ts': 547,
  '@libs/games-harness-ts': 485,
  '@libs/game-session-formal-harness-ts': 303,
  '@libs/billing-harness-ts': 291,
  '@libs/light-cycles-harness-ts': 239,
  '@apps/synthetic-population-worker-ts': 236,
  '@pkgs/sync-engine-harness-ts': 236,
  '@pkgs/matchmaking-formal-harness-ts': 203,
  '@pkgs/db-schema-root-harness-ts': 163,
  '@libs/runtime-harness-ts': 111,
  '@pkgs/room-formal-harness-ts': 88,
  '@pkgs/db-indexes-formal-harness-ts': 69,
  '@pkgs/ui-root-harness-ts': 61,
};

export function coverageQueue<T extends { plan: { name: string } }>(
  batches: readonly T[][],
  jobs: number
): T[][] {
  const queue = [...batches];
  if (jobs <= 1) return queue;
  const seconds = (batch: T[]): number =>
    batch.reduce(
      (sum, item) => sum + (COVERAGE_SECONDS[item.plan.name] ?? 0),
      0
    );
  return queue.sort((a, b) => seconds(b) - seconds(a));
}

async function runSpecs(
  specs: readonly RunSpec[][],
  jobs: number,
  onDone: (result: RunResult) => void
): Promise<RunResult[]> {
  const queue = coverageQueue(specs, jobs);
  const results: RunResult[] = [];
  const env = coverageWorkerEnv(process.env, availableParallelism(), jobs);
  const workers = Array.from(
    { length: Math.max(1, Math.min(jobs, queue.length)) },
    () => drainQueue({ queue, limit: specs.length, env, results, onDone })
  );
  await Promise.all(workers);
  return results;
}

function collectIndex(
  results: readonly RunResult[]
): Map<string, FileCoverage> {
  const index = new Map<string, FileCoverage>();
  for (const result of results) {
    const lcovPath = join(result.coverageDir, 'lcov.info');
    if (!existsSync(lcovPath)) continue;
    for (const record of parseLcov(
      readFileSync(lcovPath, 'utf8'),
      result.cwd
    )) {
      const { path } = record;
      if (
        !path.startsWith(REPO_ROOT) ||
        path.includes(`${sep}node_modules${sep}`)
      ) {
        continue;
      }
      mergeInto(index, record);
    }
  }
  return index;
}

function reportProgress(
  result: RunResult,
  done: number,
  total: number
): string[] {
  const status =
    result.exitCode === 0 ? 'ok' : `exit ${String(result.exitCode)}`;
  const header = `[coverage] ${String(done).padStart(3)}/${String(total)} ${status.padEnd(7)} ${result.label} (${formatDuration(result.durationMs)})`;
  if (result.exitCode === 0) return [header];
  const tail = result.output.slice(-FAILURE_TAIL_CHARS).trim();
  return [header, tail === '' ? '  (no output)' : tail];
}

function writeArtifacts(
  index: ReadonlyMap<string, FileCoverage>,
  summary: CoverageSummary,
  meta: ReportMeta
): void {
  writeFileSync(join(ARTIFACT_DIR, 'lcov.info'), formatLcov(index, REPO_ROOT));
  writeFileSync(
    join(ARTIFACT_DIR, 'summary.json'),
    `${JSON.stringify({ meta, ...summary }, null, 2)}\n`
  );
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2), process.env);
  const plans = listPackagePlans(REPO_ROOT);
  const skipped = plans.filter((plan) => plan.commands.length === 0);
  const selected = plans.filter(
    (plan) => plan.commands.length > 0 && matchesFilter(plan, options.filters)
  );
  if (selected.length === 0) {
    process.stderr.write('[coverage] no packages matched\n');
    process.exit(1);
  }
  const specs = testBatches(buildSpecs(selected), true);
  removeTree(ARTIFACT_DIR);
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  process.stdout.write(
    `[coverage] ${String(specs.length)} test commands across ${String(selected.length)} packages (jobs=${String(options.jobs)})\n`
  );
  const startedAt = Date.now();
  let done = 0;
  const results = await runSpecs(specs, options.jobs, (result) => {
    done += 1;
    process.stdout.write(
      `${reportProgress(result, done, specs.length).join('\n')}\n`
    );
  });
  const durationMs = Date.now() - startedAt;
  const index = collectIndex(results);
  const summary = summarize(selected, index);
  const failed = results.filter((result) => result.exitCode !== 0);
  const meta: ReportMeta = {
    secretsEnv: process.env['SECRETS_ENV'] ?? 'dev',
    ranPackages: selected.length,
    skipped: skipped.map((plan) => plan.name),
    failed: failed.map(
      (result) => `${result.label} (exit ${String(result.exitCode)})`
    ),
    durationMs,
    artifactDir: ARTIFACT_LABEL,
  };
  writeArtifacts(index, summary, meta);
  process.stdout.write(`\n${renderReport(summary, meta).join('\n')}\n`);
  if (options.verbose) {
    process.stdout.write(`\n  skipped: ${meta.skipped.join(', ') || '-'}\n`);
  }
  const belowFloor = coverageFailures(summary.totals, options.thresholds);
  for (const failure of belowFloor) process.stderr.write(`${failure}\n`);
  process.exit(failed.length > 0 || belowFloor.length > 0 ? 1 : 0);
}

if (import.meta.main) await main();
