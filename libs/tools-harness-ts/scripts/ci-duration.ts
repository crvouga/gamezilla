// @io-wall-ok process filesystem environment clock
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

type StageBudget = {
  readonly file: string;
  readonly targetSeconds: number;
  readonly ceilingSeconds: number;
};

export type WorkflowRun = {
  readonly id?: number;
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
};

function stageBudgetOf(value: unknown): StageBudget | undefined {
  const workflows = jsonField(value, 'workflows');
  const target = jsonField(jsonField(value, 'targetSeconds'), 'max');
  const ceiling = jsonField(value, 'ceilingSeconds');
  if (
    !Array.isArray(workflows) ||
    typeof target !== 'number' ||
    typeof ceiling !== 'number'
  )
    return undefined;
  const file = jsonField(workflows[0], 'file');
  return {
    file: typeof file === 'string' ? file : '',
    targetSeconds: target,
    ceilingSeconds: ceiling,
  };
}

const STAGES = jsonField(
  JSON.parse(
    readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
  ),
  'stages'
);

function durationOf(stage: string): readonly [string, number, number] {
  const budget = stageBudgetOf(jsonField(STAGES, stage));
  if (budget === undefined) throw new Error(`No ${stage} stage budget`);
  return [budget.file, budget.targetSeconds, budget.ceilingSeconds];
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
  const start = Date.parse(run.run_started_at ?? run.created_at);
  const end =
    run.status === 'completed' ? Date.parse(run.updated_at) : now.getTime();
  const seconds = (end - start) / 1000;
  if (seconds < 0)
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
  successful.sort((left, right) => left - right);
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
  return `${stage}: ${tally.passed} successful, ${tally.failed} failed, ${tally.cancelled} cancelled, ${tally.skipped} skipped, ${tally.incomplete} incomplete, ${tally.overTarget} at or above ${target}s target, ${missedCount} over ${ceiling}s ceiling`;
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
  for (const run of runs.filter((candidate) => eligible(stage, candidate))) {
    classify(run, tally);
    const seconds = runSeconds(run, now);
    if (seconds > ceiling)
      missed.push(
        `${run.html_url} (${seconds.toFixed(0)}s, ${run.conclusion ?? run.status})`
      );
    if (seconds >= target) tally.overTarget += 1;
    if (run.conclusion === 'success') {
      tally.passed += 1;
      successful.push(seconds);
    }
  }
  const lines = [
    ...successLines(stage, successful, tally.passed, ceiling),
    summaryLine(stage, tally, budget, missed.length),
    ...missed,
  ];
  return { lines, missed: missed.length };
}

function isWorkflowRun(value: unknown): value is WorkflowRun {
  const conclusion = jsonField(value, 'conclusion');
  return (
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

function fetchRuns(repository: string, workflow: string, now: Date): RunPage[] {
  const day = 24 * 60 * 60 * 1000;
  const stamp = (date: Date) => date.toISOString().replace(/\.\d+Z$/, 'Z');
  const created = `${stamp(new Date(now.getTime() - day))}..${stamp(now)}`;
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
    const pages = fetchRuns(repository, workflow, now);
    const runs = pages.flatMap((page) => page.workflow_runs);
    const distinct = new Set(runs.map((run) => run.id)).size;
    if (distinct < (pages[0]?.total_count ?? 0))
      throw new Error(`Incomplete run history for ${stage}`);
    const report = durationReport(stage, runs, now);
    for (const line of report.lines) printLine(line);
    missed += report.missed;
  }
  return missed > 0 ? 1 : 0;
}

if (import.meta.main) process.exit(main());
