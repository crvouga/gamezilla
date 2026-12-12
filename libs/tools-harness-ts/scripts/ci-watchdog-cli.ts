#!/usr/bin/env bun
// @io-wall-ok clock filesystem process environment
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import {
  arrayOf,
  type Guard,
  isSafeInteger,
  isString,
  objectOf,
  parseChecked,
} from './checked-shape';
import { type CiBudgets, parseCiBudgets } from './ci-budgets';
import {
  ACTIVE_STATUSES,
  type Breach,
  decideAction,
  diagnostics,
  failsWatchdog,
  findBreaches,
  type JobSnapshot,
  type RunSnapshot,
  violationMarkdown,
  type WatchdogAction,
} from './ci-watchdog';
import { isQueuedBehind, isRunnerStall } from './ci-watchdog-stall';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export type Gh = (args: readonly string[]) => string;

export type WatchdogResult = {
  readonly report: string;
  readonly failed: boolean;
};

const RUN_FIELDS =
  '{id, path, event, displayTitle: .display_title, status, createdAt: (.run_started_at // .created_at), url: .html_url}';

const JOB_FIELDS =
  '{name, status, conclusion, createdAt: .created_at, startedAt: .started_at, completedAt: .completed_at, steps: [.steps[]? | {name, status, startedAt: .started_at, completedAt: .completed_at}]}';

const isNullableString: Guard<string | null> = (
  value
): value is string | null => value === null || isString(value);

const runSnapshotGuard = objectOf({
  id: isSafeInteger,
  path: isString,
  event: isString,
  displayTitle: isString,
  status: isString,
  createdAt: isString,
  url: isString,
});

const stepSnapshotGuard = objectOf({
  name: isString,
  status: isString,
  startedAt: isNullableString,
  completedAt: isNullableString,
});

const jobSnapshotGuard = objectOf({
  name: isString,
  status: isString,
  conclusion: isNullableString,
  createdAt: isString,
  startedAt: isNullableString,
  completedAt: isNullableString,
  steps: arrayOf(stepSnapshotGuard),
});

function jsonLines<T>(text: string, guard: Guard<T>): readonly T[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => parseChecked(guard, line, 'a gh JSON line'));
}

export function activeRuns(gh: Gh, repo: string): readonly RunSnapshot[] {
  const seen = new Map<number, RunSnapshot>();
  for (const status of ACTIVE_STATUSES) {
    const output = gh([
      'api',
      '--paginate',
      '-X',
      'GET',
      `repos/${repo}/actions/runs`,
      '-f',
      `status=${status}`,
      '-f',
      'per_page=100',
      '--jq',
      `.workflow_runs[] | ${RUN_FIELDS} | tojson`,
    ]);
    for (const run of jsonLines(output, runSnapshotGuard))
      seen.set(run.id, run);
  }
  return [...seen.values()];
}

export function runJobs(
  gh: Gh,
  repo: string,
  run: RunSnapshot
): readonly JobSnapshot[] {
  return jsonLines(
    gh([
      'api',
      '--paginate',
      '-X',
      'GET',
      `repos/${repo}/actions/runs/${String(run.id)}/jobs`,
      '-f',
      'filter=latest',
      '-f',
      'per_page=100',
      '--jq',
      `.jobs[] | ${JOB_FIELDS} | tojson`,
    ]),
    jobSnapshotGuard
  );
}

function cancel(gh: Gh, repo: string, run: RunSnapshot, force: boolean): void {
  gh([
    'api',
    '-X',
    'POST',
    `repos/${repo}/actions/runs/${String(run.id)}/${force ? 'force-cancel' : 'cancel'}`,
  ]);
}

const REFUSED_CANCEL = /\b409\b|cannot cancel/i;

type Enforcement =
  | { readonly kind: 'none' | 'cancelled' }
  | {
      readonly kind: 'refused' | 'unavailable' | 'failed';
      readonly message: string;
    };

function enforce(
  gh: Gh,
  repo: string,
  breach: Breach,
  action: WatchdogAction
): Enforcement {
  if (action !== 'cancel' && action !== 'force-cancel') return { kind: 'none' };
  try {
    cancel(gh, repo, breach.run, action === 'force-cancel');
    return { kind: 'cancelled' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (REFUSED_CANCEL.test(message))
      return {
        kind: 'refused',
        message: `GitHub refuses to cancel this run (${message.trim()}); it is reported until GitHub clears it.`,
      };
    if (isTransientGhError(message))
      return {
        kind: 'unavailable',
        message: `GitHub could not cancel this run right now (${message.trim()}); the next sweep retries it.`,
      };
    return { kind: 'failed', message: `Cancel failed: ${message}` };
  }
}

function isPullRequestOnlyWorkflow(
  run: RunSnapshot,
  checkedOutWorkflows: ReadonlySet<string>
): boolean {
  const path = run.path.split('@')[0] ?? run.path;
  return (
    run.event === 'pull_request' &&
    path.startsWith('.github/workflows/') &&
    !checkedOutWorkflows.has(path)
  );
}

type Observed = {
  readonly breach: Breach;
  readonly jobs: readonly JobSnapshot[];
  readonly stalled: boolean;
};

const STALLED_NOTE =
  'GitHub assigned a runner that never ran a step, so no repository code spent this time; it does not fail the watchdog.';
const BLOCKED_NOTE =
  'Queued behind a run whose runner never ran a step; it is left to start once GitHub clears that one.';

function sweepBreach(
  options: {
    readonly budgets: CiBudgets;
    readonly gh: Gh;
    readonly repo: string;
    readonly nowSeconds: number;
  },
  observed: Observed,
  stalledRuns: readonly RunSnapshot[]
): { readonly section: string; readonly failed: boolean } {
  const { budgets, gh, repo, nowSeconds } = options;
  const { breach, jobs, stalled } = observed;
  const blocked =
    jobs.length === 0 &&
    stalledRuns.some((holder) => isQueuedBehind(breach.run, holder));
  const action = blocked ? 'blocked' : decideAction(budgets, breach, jobs);
  const enforcement = enforce(gh, repo, breach, action);
  const excused =
    stalled ||
    enforcement.kind === 'refused' ||
    enforcement.kind === 'unavailable';
  return {
    failed:
      enforcement.kind === 'failed' || (!excused && failsWatchdog(action)),
    section: violationMarkdown(breach, action, [
      ...diagnostics(breach, jobs, nowSeconds),
      ...(stalled ? [STALLED_NOTE] : []),
      ...(blocked ? [BLOCKED_NOTE] : []),
      ...('message' in enforcement ? [enforcement.message] : []),
    ]),
  };
}

export function runWatchdog(options: {
  readonly budgets: CiBudgets;
  readonly gh: Gh;
  readonly repo: string;
  readonly nowSeconds: number;
  readonly checkedOutWorkflows: ReadonlySet<string>;
}): WatchdogResult {
  const { gh, repo, nowSeconds, budgets, checkedOutWorkflows } = options;
  const { breaches, unbudgeted } = findBreaches(
    budgets,
    activeRuns(gh, repo),
    nowSeconds
  );
  const observed = breaches.map((breach): Observed => {
    const jobs = runJobs(gh, repo, breach.run);
    const stalled = isRunnerStall(breach, jobs, nowSeconds);
    return { breach, jobs, stalled };
  });
  const stalledRuns = observed
    .filter((entry) => entry.stalled)
    .map((entry) => entry.breach.run);
  const swept = observed.map((entry) =>
    sweepBreach(options, entry, stalledRuns)
  );
  const sections = swept.map((entry) => entry.section);
  let failed = swept.some((entry) => entry.failed);
  for (const run of unbudgeted) {
    if (isPullRequestOnlyWorkflow(run, checkedOutWorkflows)) continue;
    failed = true;
    sections.push(
      `### ${run.path} has no CI stage\n\nRun: ${run.url}\n\nAdd the workflow to a stage in libs/tools-harness-ts/ci-budgets.json so it inherits a performance budget.`
    );
  }
  const report =
    sections.length === 0
      ? 'Every budgeted active run is inside its stage ceiling.'
      : sections.join('\n\n');
  return { report, failed };
}

function spawnGh(args: readonly string[]) {
  return spawnSync('gh', [...args], { encoding: 'utf8' });
}

const GH_RETRY_DELAYS_SECONDS = [1, 2];

function sleepBeforeRetry(seconds: number): void {
  const result = spawnSync('sleep', [String(seconds)], { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(`sleep failed: ${result.error?.message ?? result.stderr}`);
}

const UNPARSEABLE_RESPONSE = /\bunexpected end of JSON input\b/i;

function isTransientGhError(stderr: string): boolean {
  const status = /\(?HTTP ([1-5]\d{2})\)?/i.exec(stderr)?.[1];
  if (status !== undefined) return status.startsWith('5');
  if (UNPARSEABLE_RESPONSE.test(stderr)) return true;
  return /^Get "https?:\/\/[^"]+": .*\b(?:connection reset by peer|connection refused|i\/o timeout|TLS handshake timeout|context deadline exceeded|temporary failure in name resolution|EOF)\s*$/im.test(
    stderr
  );
}

const CANCEL_ENDPOINT = /\/(?:force-)?cancel$/;

function isIdempotentApiCall(
  args: readonly string[],
  method: string | undefined
): boolean {
  if (args[0] !== 'api') return false;
  if (method === 'GET') return true;
  return method === 'POST' && CANCEL_ENDPOINT.test(args.at(-1) ?? '');
}

export function ghCommand(
  args: readonly string[],
  execute = spawnGh,
  sleep = sleepBeforeRetry
): string {
  const methodFlag = args.indexOf('-X');
  const method = methodFlag === -1 ? undefined : args[methodFlag + 1];
  const isApiRead = isIdempotentApiCall(args, method);
  let result = execute(args);
  for (const delay of GH_RETRY_DELAYS_SECONDS) {
    if (
      result.status === 0 ||
      !isApiRead ||
      result.stderr === null ||
      !isTransientGhError(result.stderr)
    )
      break;
    sleep(delay);
    result = execute(args);
  }
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 4).join(' ')} failed: ${result.error?.message ?? result.stderr}`
    );
  return result.stdout;
}

function checkedOutWorkflows(): ReadonlySet<string> {
  const result = spawnSync(
    'git',
    [
      'ls-tree',
      '-rz',
      '--name-only',
      '--full-tree',
      'HEAD',
      '--',
      '.github/workflows',
    ],
    { encoding: 'utf8' }
  );
  if (result.status !== 0)
    throw new Error(
      `Cannot list checked-out workflows: ${result.error?.message ?? result.stderr}`
    );
  return new Set(result.stdout.split('\0').filter(Boolean));
}

function main(): number {
  const repo = process.env['GITHUB_REPOSITORY'];
  if (repo === undefined || repo === '')
    throw new Error('GITHUB_REPOSITORY is required');
  const budgets = parseCiBudgets(
    readFileSync(new URL('../ci-budgets.json', import.meta.url), 'utf8')
  );
  const result = runWatchdog({
    budgets,
    gh: ghCommand,
    checkedOutWorkflows: checkedOutWorkflows(),
    repo,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  printLine(result.report);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary !== undefined && summary !== '')
    appendFileSync(summary, `${result.report}\n`);
  const sweeping = process.argv.includes('--sweep');
  return result.failed && !sweeping ? 1 : 0;
}

if (import.meta.main) {
  process.exit(main());
}
