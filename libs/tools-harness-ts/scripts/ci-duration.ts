// @io-wall-ok process filesystem environment clock
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCiBudgets } from './ci-budgets';
import { jsonField } from './json-fields';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

const HEADROOM_WARNING_FRACTION = 0.8;
const PERCENTILES = [50, 95, 99] as const;

const STAGE_LABELS = {
  pr: 'Verify PR',
  health: 'Health',
  release: 'Release',
  nightly: 'Verify Nightly',
} as const;

export type WorkflowRun = {
  readonly id?: number;
  readonly run_attempt?: number;
  readonly event: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly head_branch?: string;
  readonly display_title?: string;
  readonly created_at: string;
  readonly run_started_at?: string | null;
  readonly updated_at: string;
  readonly html_url: string;
};

type RunPage = {
  readonly total_count: number;
  readonly workflow_runs: readonly WorkflowRun[];
};

export type DurationReport = {
  readonly lines: readonly string[];
  readonly missed: number;
  readonly violations: readonly string[];
};

const STAGES = parseCiBudgets(
  readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
).stages;

function durationOf(stage: string): readonly [string, number, number] {
  const budget = STAGES[stage];
  const file = budget?.workflows[0]?.file;
  if (!file || !budget) throw new Error(`No ${stage} stage budget`);
  return [file, budget.targetSeconds.max, budget.ceilingSeconds];
}

export const WORKFLOW_DURATION_SECONDS: Readonly<
  Record<string, readonly [string, number, number]>
> = Object.fromEntries(
  Object.entries(STAGE_LABELS).map(
    ([stage, label]): readonly [string, readonly [string, number, number]] => [
      label,
      durationOf(stage),
    ]
  )
);

function eligible(stage: string, run: WorkflowRun): boolean {
  if (stage === 'Verify PR') return run.event === 'pull_request';
  if (stage === 'Health')
    return run.event === 'schedule' || run.event === 'workflow_dispatch';
  if (stage === 'Release')
    return (
      run.head_branch === 'main' &&
      ['Release · push', 'Release · manual'].includes(run.display_title ?? '')
    );
  return ['Verify Nightly · schedule', 'Verify Nightly · manual'].includes(
    run.display_title ?? ''
  );
}

function rankedSeconds(sorted: readonly number[], percentile: number): number {
  return sorted[Math.ceil((sorted.length * percentile) / 100) - 1] ?? 0;
}

type Tally = {
  passed: number;
  failed: number;
  cancelled: number;
  skipped: number;
  incomplete: number;
  overTarget: number;
};

function emptyTally(): Tally {
  return {
    passed: 0,
    failed: 0,
    cancelled: 0,
    skipped: 0,
    incomplete: 0,
    overTarget: 0,
  };
}

function classify(run: WorkflowRun, tally: Tally): void {
  if (run.status !== 'completed') tally.incomplete += 1;
  else if (run.conclusion === 'cancelled') tally.cancelled += 1;
  else if (run.conclusion === 'skipped') tally.skipped += 1;
  else if (run.conclusion !== 'success') tally.failed += 1;
}

function runSeconds(run: WorkflowRun, now: Date): number {
  const start = Date.parse(
    run.run_attempt === 1
      ? run.created_at
      : (run.run_started_at ?? run.created_at)
  );
  const end =
    run.status === 'completed' ? Date.parse(run.updated_at) : now.getTime();
  const seconds = (end - start) / 1000;
  if (!Number.isFinite(seconds) || seconds < 0)
    throw new Error(`Invalid run timestamps for ${run.html_url}`);
  return seconds;
}

function successLines(
  stage: string,
  successful: number[],
  passed: number,
  ceiling: number
): string[] {
  if (successful.length === 0) return [];

  const lines = PERCENTILES.map(
    (percentile) =>
      `${stage} successful p${percentile}: ${rankedSeconds(successful, percentile).toFixed(0)}s (n=${passed})`
  );
  lines.push(
    `${stage} successful max: ${(successful.at(-1) ?? 0).toFixed(0)}s (n=${passed})`
  );
  const p95 = rankedSeconds(successful, 95);
  if (p95 > ceiling * HEADROOM_WARNING_FRACTION)
    lines.push(
      `::warning::${stage} p95 ${p95.toFixed(0)}s is above ${HEADROOM_WARNING_FRACTION * 100}% of its ${ceiling}s ceiling; remove the bottleneck before it breaches`
    );
  return lines;
}

function summaryLine(
  stage: string,
  tally: Tally,
  budget: readonly [string, number, number],
  missedCount: number
): string {
  const [, target, ceiling] = budget;
  return `${stage}: ${tally.passed} successful, ${tally.failed} failed, ${tally.cancelled} cancelled, ${tally.skipped} skipped, ${tally.incomplete} incomplete, ${tally.overTarget} above ${target}s target, ${missedCount} over ${ceiling}s ceiling`;
}

const MIN_FIRST_ATTEMPT_PERCENT = 99;

function firstAttemptVerdict(
  stage: string,
  run: WorkflowRun,
  now: Date
): boolean {
  if ((run.run_attempt ?? 1) !== 1) return false;
  return (
    run.conclusion === 'success' ||
    (stage === STAGE_LABELS.pr &&
      run.conclusion === 'failure' &&
      runSeconds(run, now) < (STAGES['pr']?.stopSeconds ?? 0))
  );
}

function completedP95(completed: readonly WorkflowRun[], now: Date): number {
  const feedback = completed
    .map((run) => runSeconds(run, now))
    .sort((a, b) => a - b);
  return rankedSeconds(feedback, 95);
}

function hasRecentSchedule(runs: readonly WorkflowRun[], now: Date): boolean {
  return runs.some(
    (run) =>
      run.event === 'schedule' &&
      (run.conclusion === 'success' || run.conclusion === 'failure') &&
      now.getTime() - Date.parse(run.created_at) <= 48 * 3600_000
  );
}

function firstAttemptRate(
  stage: string,
  completed: readonly WorkflowRun[],
  now: Date
) {
  const violations: string[] = [];
  const good = completed.filter((run) =>
    firstAttemptVerdict(stage, run, now)
  ).length;
  const percent = (100 * good) / completed.length;
  const metric = stage === STAGE_LABELS.pr ? 'verdict' : 'success';
  const line = `${stage} first-attempt ${metric} rate ${percent.toFixed(2)}% (${good}/${completed.length}, minimum ${MIN_FIRST_ATTEMPT_PERCENT}%)`;
  if (percent < MIN_FIRST_ATTEMPT_PERCENT)
    violations.push(
      `${stage} first-attempt ${metric} rate below ${MIN_FIRST_ATTEMPT_PERCENT}%`
    );
  return { line, violations };
}

function headroomLines(
  stage: string,
  target: number,
  observed: number
): string[] {
  if (observed === 0) return [];
  const goal = Math.floor(target * HEADROOM_WARNING_FRACTION);
  const prefix = observed > goal ? '::warning::' : '';
  return [
    `${prefix}${stage} p95 headroom goal ≤${goal}s (20% below ${target}s target), observed ${observed}s`,
  ];
}

function objectives(
  stage: string,
  runs: readonly WorkflowRun[],
  successful: readonly number[],
  now: Date
) {
  const target = WORKFLOW_DURATION_SECONDS[stage]?.[1] ?? 0;
  const violations: string[] = [];
  const lines: string[] = [];
  if (stage === STAGE_LABELS.health) return { lines, violations };
  const completed = runs.filter(
    (run) =>
      run.status === 'completed' &&
      !(stage === STAGE_LABELS.pr && run.conclusion === 'cancelled')
  );
  if (stage === STAGE_LABELS.nightly && !hasRecentSchedule(completed, now))
    violations.push('No completed scheduled Nightly in 48 hours');
  if (!completed.length) {
    lines.push(`${stage} has no eligible completed runs`);
    return { lines, violations };
  }
  const rate = firstAttemptRate(stage, completed, now);
  lines.push(rate.line);
  violations.push(...rate.violations);
  const p95 = rankedSeconds(successful, 95);
  const feedbackP95 = completedP95(completed, now);
  const observed = stage === STAGE_LABELS.pr ? Math.max(p95, feedbackP95) : p95;
  lines.push(...headroomLines(stage, target, observed));
  if (stage === STAGE_LABELS.pr) {
    lines.push(`${stage} completed p95 ${feedbackP95}s (target ${target}s)`);
    if (feedbackP95 > target)
      violations.push(
        `${stage} completed p95 ${feedbackP95}s exceeds ${target}s`
      );
  }
  if (p95 > target)
    violations.push(`${stage} successful p95 ${p95}s exceeds ${target}s`);
  return { lines, violations };
}

export function durationReport(
  stage: string,
  runs: readonly WorkflowRun[],
  now: Date
): DurationReport {
  const budget: readonly [string, number, number] = WORKFLOW_DURATION_SECONDS[
    stage
  ] ?? ['', 0, 0];
  const [, target, ceiling] = budget;
  const tally = emptyTally();
  const missed: string[] = [];
  const successful: number[] = [];
  const selected = runs.filter((candidate) => eligible(stage, candidate));
  for (const run of selected) {
    classify(run, tally);
    const seconds = runSeconds(run, now);
    if (seconds > ceiling)
      missed.push(
        `${run.html_url} (${seconds.toFixed(0)}s, ${run.conclusion ?? run.status})`
      );
    if (seconds > target) tally.overTarget += 1;
    if (run.conclusion === 'success') {
      tally.passed += 1;
      successful.push(seconds);
    }
  }
  successful.sort((left, right) => left - right);
  const stats = successLines(stage, successful, tally.passed, ceiling);
  const result = objectives(stage, selected, successful, now);
  const lines = [
    ...stats,
    ...result.lines,
    ...result.violations.map((message) => `::error::${message}`),
    summaryLine(stage, tally, budget, missed.length),
    ...missed,
  ];
  return { lines, missed: missed.length, violations: result.violations };
}

function isWorkflowRun(value: unknown): value is WorkflowRun {
  const conclusion = jsonField(value, 'conclusion');
  return (
    typeof jsonField(value, 'id') === 'number' &&
    typeof jsonField(value, 'run_attempt') === 'number' &&
    typeof jsonField(value, 'event') === 'string' &&
    typeof jsonField(value, 'status') === 'string' &&
    (conclusion === null || typeof conclusion === 'string') &&
    typeof jsonField(value, 'created_at') === 'string' &&
    typeof jsonField(value, 'updated_at') === 'string' &&
    typeof jsonField(value, 'html_url') === 'string'
  );
}

function isRunPage(value: unknown): value is RunPage {
  const runs = jsonField(value, 'workflow_runs');
  return (
    typeof jsonField(value, 'total_count') === 'number' &&
    Array.isArray(runs) &&
    runs.every(isWorkflowRun)
  );
}

function parseRunPages(text: string): RunPage[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || !parsed.every(isRunPage))
    throw new Error('gh api returned a malformed workflow run page');
  return parsed;
}

export function historyWindows(workflow: string, now: Date): string[] {
  const days = workflow === STAGES['nightly']?.workflows[0]?.file ? 7 : 1;
  const parts = workflow === STAGES['pr']?.workflows[0]?.file ? 4 : 1;
  const end = Math.floor(now.getTime() / 1000);
  const width = (days * 86400) / parts;
  const stamp = (seconds: number) =>
    new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
  return Array.from({ length: parts }, (_, i) => {
    const start = end - (parts - i) * width;
    return (
      stamp(start) + '..' + stamp(i === parts - 1 ? end : start + width - 1)
    );
  });
}

function fetchRuns(
  repository: string,
  workflow: string,
  created: string
): RunPage[] {
  const url = `repos/${repository}/actions/workflows/${workflow}/runs?per_page=100&created=${created}`;
  const result = spawnSync('gh', ['api', '--paginate', '--slurp', url], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return parseRunPages(result.stdout);
}

function main(): number {
  const repository = process.env['GITHUB_REPOSITORY'];
  if (repository === undefined) throw new Error('GITHUB_REPOSITORY is unset');
  const now = new Date();
  let missed = 0;
  for (const [stage, [workflow]] of Object.entries(WORKFLOW_DURATION_SECONDS)) {
    const runs = historyWindows(workflow, now).flatMap((created) => {
      const pages = fetchRuns(repository, workflow, created);
      const unique = new Map(
        pages.flatMap((page) => page.workflow_runs).map((run) => [run.id, run])
      );
      if (unique.size !== pages[0]?.total_count)
        throw new Error(
          'Incomplete run history for ' + stage + ' in ' + created
        );
      return [...unique.values()];
    });
    const report = durationReport(stage, runs, now);
    for (const line of report.lines) printLine(line);
    missed += report.missed + report.violations.length;
  }
  return missed > 0 ? 1 : 0;
}

if (import.meta.main) process.exit(main());
