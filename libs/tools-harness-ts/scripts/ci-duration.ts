// @io-wall-ok process filesystem environment clock
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const HEADROOM_WARNING_FRACTION = 0.8;
const PERCENTILES = [50, 95, 99] as const;

const STAGE_LABELS = {
  pr: 'Verify PR',
  health: 'Health',
  release: 'Release',
  nightly: 'Verify Nightly',
} as const;

type StageBudget = {
  readonly workflows: readonly { readonly file: string }[];
  readonly targetSeconds: { readonly max: number };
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
  readonly updated_at: string;
  readonly html_url: string;
};

export type DurationReport = {
  readonly lines: readonly string[];
  readonly missed: number;
};

function loadBudgets(): Readonly<Record<string, StageBudget>> {
  const budgets = JSON.parse(
    readFileSync(join(import.meta.dirname, '../ci-budgets.json'), 'utf8')
  ) as { stages: Record<string, StageBudget> };
  return budgets.stages;
}

export const WORKFLOW_DURATION_SECONDS: Readonly<
  Record<string, readonly [string, number, number]>
> = Object.fromEntries(
  Object.entries(STAGE_LABELS).map(([stage, label]) => {
    const budget = loadBudgets()[stage];
    if (budget === undefined) throw new Error(`No ${stage} stage budget`);
    return [
      label,
      [
        budget.workflows[0]?.file ?? '',
        budget.targetSeconds.max,
        budget.ceilingSeconds,
      ] as const,
    ];
  })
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

function classify(run: WorkflowRun, tally: Tally): void {
  if (run.status !== 'completed') tally.incomplete += 1;
  else if (run.conclusion === 'cancelled') tally.cancelled += 1;
  else if (run.conclusion === 'skipped') tally.skipped += 1;
  else if (run.conclusion !== 'success') tally.failed += 1;
}

export function durationReport(
  stage: string,
  runs: readonly WorkflowRun[],
  now: Date
): DurationReport {
  const [, target, ceiling] = WORKFLOW_DURATION_SECONDS[stage] ?? ['', 0, 0];
  const tally: Tally = {
    passed: 0,
    failed: 0,
    cancelled: 0,
    skipped: 0,
    incomplete: 0,
    overTarget: 0,
  };
  const missed: string[] = [];
  const successful: number[] = [];
  for (const run of runs.filter((candidate) => eligible(stage, candidate))) {
    classify(run, tally);
    const start = Date.parse(run.created_at);
    const end =
      run.status === 'completed' ? Date.parse(run.updated_at) : now.getTime();
    const seconds = (end - start) / 1000;
    if (seconds < 0)
      throw new Error(`Invalid run timestamps for ${run.html_url}`);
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
  const lines: string[] = [];
  if (successful.length > 0) {
    successful.sort((left, right) => left - right);
    for (const percentile of PERCENTILES)
      lines.push(
        `${stage} successful p${percentile}: ${rankedSeconds(successful, percentile).toFixed(0)}s (n=${tally.passed})`
      );
    lines.push(
      `${stage} successful max: ${(successful.at(-1) ?? 0).toFixed(0)}s (n=${tally.passed})`
    );
    const p95 = rankedSeconds(successful, 95);
    if (p95 > ceiling * HEADROOM_WARNING_FRACTION)
      lines.push(
        `::warning::${stage} p95 ${p95.toFixed(0)}s is above ${HEADROOM_WARNING_FRACTION * 100}% of its ${ceiling}s ceiling; remove the bottleneck before it breaches`
      );
  }
  lines.push(
    `${stage}: ${tally.passed} successful, ${tally.failed} failed, ${tally.cancelled} cancelled, ${tally.skipped} skipped, ${tally.incomplete} incomplete, ${tally.overTarget} at or above ${target}s target, ${missed.length} over ${ceiling}s ceiling`,
    ...missed
  );
  return { lines, missed: missed.length };
}

function fetchRuns(repository: string, workflow: string, now: Date) {
  const day = 24 * 60 * 60 * 1000;
  const stamp = (date: Date) => date.toISOString().replace(/\.\d+Z$/, 'Z');
  const created = `${stamp(new Date(now.getTime() - day))}..${stamp(now)}`;
  const url = `repos/${repository}/actions/workflows/${workflow}/runs?per_page=100&created=${created}`;
  const result = spawnSync('gh', ['api', '--paginate', '--slurp', url], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout) as {
    total_count: number;
    workflow_runs: WorkflowRun[];
  }[];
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
    for (const line of report.lines) console.log(line);
    missed += report.missed;
  }
  return missed > 0 ? 1 : 0;
}

if (import.meta.main) process.exit(main());
