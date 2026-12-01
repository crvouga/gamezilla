#!/usr/bin/env bun
// @io-wall-ok
import { spawnSync } from 'node:child_process';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUDGETS_PATH, parseCiBudgets } from './ci-budgets';

type Stage = 'Verify PR' | 'Health' | 'Release' | 'Verify Nightly';

type Budget = {
  readonly workflow: string;
  readonly targetSeconds: number;
  readonly ceilingSeconds: number;
};

const HEADROOM_WARNING_FRACTION = 0.8;
const STAGE_NAMES: Readonly<Record<string, Stage>> = {
  pr: 'Verify PR',
  health: 'Health',
  release: 'Release',
  nightly: 'Verify Nightly',
};

export type WorkflowRun = {
  readonly event: string;
  readonly head_branch: string;
  readonly display_title: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly html_url: string;
  readonly id?: number;
};

export function durationTable(
  budgetsText: string
): Readonly<Record<Stage, Budget>> {
  const { stages } = parseCiBudgets(budgetsText);
  const table: Partial<Record<Stage, Budget>> = {};
  for (const [key, stage] of Object.entries(stages)) {
    const name = STAGE_NAMES[key];
    const workflow = stage.workflows[0]?.file;
    if (name !== undefined && workflow !== undefined)
      table[name] = {
        workflow,
        targetSeconds: stage.targetSeconds.max,
        ceilingSeconds: stage.ceilingSeconds,
      };
  }
  return table as Readonly<Record<Stage, Budget>>;
}

export const BUDGETS = durationTable(
  readFileSync(join(import.meta.dirname, '../../..', BUDGETS_PATH), 'utf8')
);

const RELEASE_TITLES = ['Release · push', 'Release · manual'];
const NIGHTLY_TITLES = ['Verify Nightly · schedule', 'Verify Nightly · manual'];

function eligible(stage: Stage, run: WorkflowRun): boolean {
  switch (stage) {
    case 'Verify PR':
      return run.event === 'pull_request';
    case 'Health':
      return run.event === 'schedule' || run.event === 'workflow_dispatch';
    case 'Release':
      return (
        run.head_branch === 'main' && RELEASE_TITLES.includes(run.display_title)
      );
    case 'Verify Nightly':
      return NIGHTLY_TITLES.includes(run.display_title);
  }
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

function elapsedSeconds(run: WorkflowRun, now: Date): number {
  const start = Date.parse(run.created_at);
  const end =
    run.status === 'completed' ? Date.parse(run.updated_at) : now.getTime();
  const seconds = (end - start) / 1000;
  if (seconds < 0)
    throw new Error(`Invalid run timestamps for ${run.html_url}`);
  return seconds;
}

export function nearestRank(sorted: readonly number[], percentile: number) {
  return sorted[Math.ceil((sorted.length * percentile) / 100) - 1] ?? 0;
}

export function report(
  stage: Stage,
  runs: readonly WorkflowRun[],
  now: Date,
  print: (line: string) => void = console.log
): number {
  const { targetSeconds, ceilingSeconds } = BUDGETS[stage];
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
    const seconds = elapsedSeconds(run, now);
    if (seconds > ceilingSeconds)
      missed.push(
        `${run.html_url} (${seconds.toFixed(0)}s, ${run.conclusion ?? run.status})`
      );
    if (seconds >= targetSeconds) tally.overTarget += 1;
    if (run.conclusion === 'success') {
      tally.passed += 1;
      successful.push(seconds);
    }
  }
  successful.sort((a, b) => a - b);
  if (successful.length > 0) {
    for (const percentile of [50, 95, 99])
      print(
        `${stage} successful p${percentile}: ${nearestRank(successful, percentile).toFixed(0)}s (n=${tally.passed})`
      );
    print(
      `${stage} successful max: ${(successful.at(-1) ?? 0).toFixed(0)}s (n=${tally.passed})`
    );
    const p95 = nearestRank(successful, 95);
    if (p95 > ceilingSeconds * HEADROOM_WARNING_FRACTION)
      print(
        `::warning::${stage} p95 ${p95.toFixed(0)}s is above ${(HEADROOM_WARNING_FRACTION * 100).toFixed(0)}% of its ${String(ceilingSeconds)}s ceiling; remove the bottleneck before it breaches`
      );
  }
  print(
    `${stage}: ${tally.passed} successful, ${tally.failed} failed, ${tally.cancelled} cancelled, ` +
      `${tally.skipped} skipped, ${tally.incomplete} incomplete, ${tally.overTarget} at or above ` +
      `${targetSeconds}s target, ${missed.length} over ${ceilingSeconds}s ceiling`
  );
  for (const line of missed) print(line);
  return missed.length;
}

type RunPage = {
  readonly total_count: number;
  readonly workflow_runs: readonly WorkflowRun[];
};

function readRuns(
  repository: string,
  workflow: string,
  since: string,
  until: string
): { readonly runs: readonly WorkflowRun[]; readonly total: number } {
  const url = `repos/${repository}/actions/workflows/${workflow}/runs?per_page=100&created=${since}..${until}`;
  const result = spawnSync('gh', ['api', '--paginate', '--slurp', url], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(result.stderr);
  const pages = JSON.parse(result.stdout) as readonly RunPage[];
  return {
    runs: pages.flatMap((page) => page.workflow_runs),
    total: pages[0]?.total_count ?? 0,
  };
}

function isoSeconds(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

export function main(
  repository: string,
  now: Date,
  read: typeof readRuns = readRuns
): number {
  const since = isoSeconds(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const until = isoSeconds(now);
  let missed = 0;
  for (const stage of Object.keys(BUDGETS) as Stage[]) {
    const { runs, total } = read(
      repository,
      BUDGETS[stage].workflow,
      since,
      until
    );
    if (new Set(runs.map((run) => run.id)).size < total)
      throw new Error(`Incomplete run history for ${stage}`);
    missed += report(stage, runs, now);
  }
  return missed > 0 ? 1 : 0;
}

if (import.meta.main) {
  const repository = process.env['GITHUB_REPOSITORY'];
  if (repository === undefined)
    throw new Error('GITHUB_REPOSITORY is required');
  process.exit(main(repository, new Date()));
}
