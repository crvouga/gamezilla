#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrayOf,
  isNumber,
  isRecord,
  isString,
  nullable,
  optional,
  parseJson,
  recordOf,
} from './json-narrow';

const MAXIMUM_JOBS = 256;
const REVISION_JOB = /^verify-nightly:pr-load \(([0-9a-f]{40})\)$/;

export type Job = {
  readonly name: string;
  readonly conclusion: string | null;
  readonly created_at: string;
  readonly started_at: string;
  readonly completed_at: string;
  readonly runner_id?: number | null;
  readonly steps: readonly {
    readonly name: string;
    readonly conclusion: string | null;
    readonly started_at: string;
    readonly completed_at: string;
  }[];
};

export type Metrics = {
  readonly revision: string;
  readonly exitCode: number;
  readonly tasks?: number;
  readonly hits?: number;
  readonly phases: Readonly<Record<string, number>>;
  readonly cpuFraction?: number;
  readonly peakHostMemoryFraction?: number;
  readonly maxProcessRssKiB: number;
};

export type Run = {
  readonly html_url: string;
  readonly run_attempt: number;
  readonly status: string;
};

type Step = Job['steps'][number];
type StepEntry = { readonly job: Job; readonly step: Step };

const isNumberRecord = recordOf(isNumber);
const isOptionalNumber = optional(isNumber);
const isNullableString = nullable(isString);
const isOptionalRunnerId = optional(nullable(isNumber));

function isMetrics(value: unknown): value is Metrics {
  return (
    isRecord(value) &&
    isString(value['revision']) &&
    isNumber(value['exitCode']) &&
    isNumberRecord(value['phases']) &&
    isNumber(value['maxProcessRssKiB']) &&
    isOptionalNumber(value['tasks']) &&
    isOptionalNumber(value['hits']) &&
    isOptionalNumber(value['cpuFraction']) &&
    isOptionalNumber(value['peakHostMemoryFraction'])
  );
}

function isStep(value: unknown): value is Step {
  return (
    isRecord(value) &&
    isString(value['name']) &&
    isNullableString(value['conclusion']) &&
    isString(value['started_at']) &&
    isString(value['completed_at'])
  );
}

const isSteps = arrayOf(isStep);

function isJob(value: unknown): value is Job {
  return (
    isRecord(value) &&
    isString(value['name']) &&
    isNullableString(value['conclusion']) &&
    isString(value['created_at']) &&
    isString(value['started_at']) &&
    isString(value['completed_at']) &&
    isOptionalRunnerId(value['runner_id']) &&
    isSteps(value['steps'])
  );
}

function isRun(value: unknown): value is Run & { readonly created_at: string } {
  return (
    isRecord(value) &&
    isString(value['html_url']) &&
    isNumber(value['run_attempt']) &&
    isString(value['status']) &&
    isString(value['created_at'])
  );
}

function isJobPage(value: unknown): value is { readonly jobs: readonly Job[] } {
  return isRecord(value) && arrayOf(isJob)(value['jobs']);
}

const isJobPages = arrayOf(isJobPage);

const seconds = (value: string) => Date.parse(value) / 1000;

export function distribution(values: Iterable<number>): {
  readonly samples: number;
  readonly p95: number | null;
} {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    samples: sorted.length,
    p95:
      sorted.length === 0
        ? null
        : (sorted[Math.ceil(0.95 * sorted.length) - 1] ?? null),
  };
}

function matchByRevision(jobs: readonly Job[]): Map<string, Job> {
  const matched = new Map<string, Job>();
  for (const job of jobs) {
    const revision = REVISION_JOB.exec(job.name)?.[1];
    if (revision === undefined) throw new Error(`Unexpected job ${job.name}`);
    if (matched.has(revision))
      throw new Error(`Duplicate worker for ${revision}`);
    matched.set(revision, job);
  }
  return matched;
}

function measuredSummary(good: readonly Metrics[]) {
  const taskCount = good.reduce((sum, m) => sum + (m.tasks ?? 0), 0);
  return {
    planSeconds: distribution(
      good.flatMap((m) =>
        m.phases['plan'] === undefined ? [] : [m.phases['plan']]
      )
    ),
    executionSeconds: distribution(
      good.flatMap((m) =>
        m.phases['turbo'] === undefined ? [] : [m.phases['turbo']]
      )
    ),
    cacheHitFraction:
      taskCount > 0
        ? good.reduce((sum, m) => sum + (m.hits ?? 0), 0) / taskCount
        : null,
    cpuFraction: distribution(
      good.flatMap((m) => (m.cpuFraction === undefined ? [] : [m.cpuFraction]))
    ),
    peakHostMemoryFraction: distribution(
      good.flatMap((m) =>
        m.peakHostMemoryFraction === undefined ? [] : [m.peakHostMemoryFraction]
      )
    ),
    maxProcessRssKiB: distribution(good.map((m) => m.maxProcessRssKiB)),
  };
}

function stepEntries(jobs: readonly Job[]): StepEntry[] {
  return jobs.flatMap((job) => job.steps.map((step) => ({ job, step })));
}

function setupSeconds(entries: readonly StepEntry[]) {
  return distribution(
    entries
      .filter(
        ({ step }) =>
          step.name === 'Set up job' && step.conclusion === 'success'
      )
      .map(({ step }) => seconds(step.completed_at) - seconds(step.started_at))
  );
}

function checkoutSeconds(entries: readonly StepEntry[]) {
  return distribution(
    entries
      .filter(
        ({ step }) =>
          step.name === 'Execute PR checks' &&
          (step.conclusion === 'success' || step.conclusion === 'failure')
      )
      .map(
        ({ job, step }) => seconds(step.started_at) - seconds(job.started_at)
      )
  );
}

function workerMinutesPerPass(
  ran: readonly Job[],
  passedCount: number
): number | null {
  if (passedCount === 0) return null;
  const workerSeconds = ran.reduce(
    (sum, job) => sum + seconds(job.completed_at) - seconds(job.started_at),
    0
  );
  return workerSeconds / (60 * passedCount);
}

export function summarize(
  run: Run & { readonly created_at: string },
  jobs: readonly Job[],
  metrics: ReadonlyMap<string, Metrics>
) {
  const passed = jobs.filter((job) => job.conclusion === 'success');
  const creation = seconds(run.created_at);
  const elapsed =
    Math.max(...jobs.map((job) => seconds(job.completed_at))) - creation;
  const matched = matchByRevision(jobs);
  if ([...metrics.keys()].some((revision) => !matched.has(revision)))
    throw new Error('Measurements include revisions outside this run');
  const good = [...metrics]
    .filter(
      ([revision, measured]) =>
        matched.get(revision)?.conclusion === 'success' &&
        measured.exitCode === 0
    )
    .map(([, measured]) => measured);
  const steps = stepEntries(jobs);
  const ran = jobs.filter((job) => job.runner_id);
  return {
    run: run.html_url,
    attempt: run.run_attempt,
    jobs: jobs.length,
    passed: passed.length,
    failedOrCancelled: jobs.length - passed.length,
    missingMeasurements: [...matched.keys()]
      .filter((r) => !metrics.has(r))
      .sort(),
    elapsedSeconds: elapsed,
    verifiedPerMinute: (60 * passed.length) / elapsed,
    queueSeconds: distribution(
      ran.map((job) => seconds(job.started_at) - seconds(job.created_at))
    ),
    runnerSetupSeconds: setupSeconds(steps),
    checkoutAndSetupSeconds: checkoutSeconds(steps),
    successfulValidationSeconds: distribution(
      passed.map((job) => seconds(job.completed_at) - creation)
    ),
    ...measuredSummary(good),
    workerMinutesPerPass: workerMinutesPerPass(ran, passed.length),
  };
}

function output(command: string, args: readonly string[]): string {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

export function dispatchRevisions(
  size: number,
  commit: string,
  skip: number,
  read: (args: readonly string[]) => string = (args) => output('git', args)
): string[] {
  if (!(size >= 1 && size <= MAXIMUM_JOBS) || skip < 0)
    throw new Error(
      'Expected 1–256 matrix jobs and a nonnegative history offset'
    );
  const revisions = read([
    'rev-list',
    '--first-parent',
    `--skip=${String(skip)}`,
    `--max-count=${String(size)}`,
    commit,
  ])
    .split('\n')
    .filter(Boolean);
  if (new Set(revisions).size !== size)
    throw new Error(
      `Requested ${String(size)} distinct revisions; found ${String(revisions.length)}`
    );
  return revisions;
}

function dispatch(size: number, ref: string, base: string, skip: number): void {
  const commit = output('git', [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${base}^{commit}`,
  ]);
  execFileSync('git', ['merge-base', '--is-ancestor', commit, 'origin/main']);
  const revisions = dispatchRevisions(size, commit, skip);
  const inputs = {
    group: 'pr-load',
    'pr-load-revisions': JSON.stringify(revisions),
  };
  const result = spawnSync(
    'gh',
    ['workflow', 'run', 'verify-nightly.yml', '--ref', ref, '--json'],
    {
      input: JSON.stringify(inputs),
      encoding: 'utf8',
      stdio: ['pipe', 'inherit', 'inherit'],
    }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function readMetrics(root: string): Map<string, Metrics> {
  const metrics = new Map<string, Metrics>();
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('pr-load-')) continue;
    const data = parseJson(
      readFileSync(join(root, entry.name, 'metrics.json'), 'utf8'),
      isMetrics,
      `${entry.name}/metrics.json`
    );
    if (entry.name !== `pr-load-${data.revision}`)
      throw new Error(`Artifact revision mismatch in ${entry.name}`);
    metrics.set(data.revision, data);
  }
  return metrics;
}

function report(runId: number, expected: number): void {
  if (runId < 1 || expected < 1)
    throw new Error('Run ID and expected job count must be positive');
  const api = `repos/{owner}/{repo}/actions/runs/${String(runId)}`;
  const run = parseJson(output('gh', ['api', api]), isRun, 'workflow run');
  if (run.status !== 'completed')
    throw new Error(`Run ${String(runId)} is still ${run.status}`);
  const pages = parseJson(
    output('gh', [
      'api',
      '--paginate',
      '--slurp',
      `${api}/attempts/${String(run.run_attempt)}/jobs?per_page=100`,
    ]),
    isJobPages,
    'workflow job pages'
  );
  const jobs = pages
    .flatMap((page) => page.jobs)
    .filter((job) => job.name.startsWith('verify-nightly:pr-load ('));
  if (jobs.length !== expected)
    throw new Error(
      `Expected ${String(expected)} workload jobs; GitHub reported ${String(jobs.length)}`
    );
  const root = join(
    '.cache/pr-load-reports',
    String(runId),
    String(run.run_attempt)
  );
  mkdirSync(root, { recursive: true });
  execFileSync(
    'gh',
    ['run', 'download', String(runId), '--pattern', 'pr-load-*', '--dir', root],
    { stdio: 'inherit' }
  );
  const text = JSON.stringify(summarize(run, jobs, readMetrics(root)), null, 2);
  process.stdout.write(`${text}\n`);
  writeFileSync(join(root, 'summary.json'), `${text}\n`);
}

function option(
  args: readonly string[],
  name: string,
  fallback: string
): string {
  const at = args.indexOf(name);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
}

if (import.meta.main) {
  const [command, first, second, ...rest] = process.argv.slice(2);
  try {
    if (command === 'dispatch') {
      const args = [first ?? '', second ?? '', ...rest];
      dispatch(
        Number(first),
        option(args, '--ref', 'main'),
        option(args, '--base', 'origin/main'),
        Number(option(args, '--skip', '0'))
      );
    } else if (command === 'report') report(Number(first), Number(second));
    else
      throw new Error(
        'Usage: pr-load-report.ts dispatch <size> [--ref r] [--base b] [--skip n] | report <run id> <expected jobs>'
      );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
