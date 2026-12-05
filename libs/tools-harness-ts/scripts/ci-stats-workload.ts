// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type LoadReport, loadReport, readLoadInput } from './ci-load';
import { deploymentTasks, isBlockingCiTask, PR_TASKS } from './ci-stage';
import { MAIN_VERIFY_TASKS } from './turbo-ci-run';
import { createTaskEstimator } from './verify-task-estimates';

export type TaskRow = {
  readonly id: string;
  readonly seconds: number;
  readonly source: 'history' | 'family' | 'fallback';
};

export type ProfileSplit = {
  readonly prSeconds: number;
  readonly releaseOnlySeconds: number;
  readonly nightlyOnlySeconds: number;
  readonly prTasks: number;
  readonly nightlyOnlyTasks: number;
  readonly longest: readonly TaskRow[];
  readonly longestPr: readonly TaskRow[];
};

export type WorkflowJobDefinition = {
  readonly id: string;
  readonly runsOn: string;
  readonly timeoutMinutes: number | undefined;
};

export type WorkflowDefinition = {
  readonly file: string;
  readonly name: string;
  readonly crons: readonly string[];
  readonly jobs: readonly WorkflowJobDefinition[];
  readonly shardCap: string | undefined;
};

export type Workload = {
  readonly load: LoadReport;
  readonly split: ProfileSplit;
  readonly workflows: readonly WorkflowDefinition[];
};

const TOP_TASKS = 12;

export function readWorkload(root: string): Workload {
  const input = readLoadInput(root);
  const estimate = createTaskEstimator(input.costs);
  const rows = input.packages.flatMap((pkg) =>
    pkg.tasks.map((task): TaskRow => {
      const id = `${pkg.name}#${task}`;
      const { seconds, durationSource } = estimate(id);
      return { id, seconds, source: durationSource };
    })
  );
  return {
    load: loadReport(input),
    split: profileSplit(rows),
    workflows: readWorkflows(join(root, '.github/workflows')),
  };
}

export function profileSplit(rows: readonly TaskRow[]): ProfileSplit {
  const release = deploymentTasks(MAIN_VERIFY_TASKS);
  const pr = rows.filter((row) => isBlockingCiTask(row.id, PR_TASKS));
  const beyondPr = rows.filter((row) => !isBlockingCiTask(row.id, PR_TASKS));
  const blocking = beyondPr.filter((row) => isBlockingCiTask(row.id, release));
  const nightly = beyondPr.filter((row) => !isBlockingCiTask(row.id, release));
  return {
    prSeconds: sum(pr),
    releaseOnlySeconds: sum(blocking),
    nightlyOnlySeconds: sum(nightly),
    prTasks: pr.length,
    nightlyOnlyTasks: nightly.length,
    longest: longest(rows),
    longestPr: longest(pr),
  };
}

function sum(rows: readonly TaskRow[]): number {
  return rows.reduce((total, row) => total + row.seconds, 0);
}

function longest(rows: readonly TaskRow[]): TaskRow[] {
  return [...rows].sort((a, b) => b.seconds - a.seconds).slice(0, TOP_TASKS);
}

function readWorkflows(dir: string): WorkflowDefinition[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.yml'))
    .sort()
    .map((file) => parseWorkflow(file, readFileSync(join(dir, file), 'utf8')));
}

type JobEntry = { id: string; runsOn: string; timeoutMinutes?: number };

function nextInJobs(inJobs: boolean, line: string): boolean {
  if (/^jobs:\s*$/.test(line)) return true;
  if (inJobs && /^\S/.test(line) && !line.startsWith('#')) return false;
  return inJobs;
}

function applyJobField(job: JobEntry, line: string): void {
  const runsOn = /^ {4}runs-on:\s*(.+?)\s*$/.exec(line)?.[1];
  if (runsOn) job.runsOn = runsOn;
  const timeout = /^ {4}timeout-minutes:\s*(\d+)\s*$/.exec(line)?.[1];
  if (timeout) job.timeoutMinutes = Number(timeout);
}

function parseJobs(lines: readonly string[]): JobEntry[] {
  const jobs: JobEntry[] = [];
  let inJobs = false;
  for (const line of lines) {
    inJobs = nextInJobs(inJobs, line);
    if (!inJobs) continue;
    const id = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)?.[1];
    if (id) jobs.push({ id, runsOn: '' });
    const job = jobs.at(-1);
    if (job) applyJobField(job, line);
  }
  return jobs;
}

export function parseWorkflow(file: string, text: string): WorkflowDefinition {
  const jobs = parseJobs(text.split('\n'));
  return {
    file,
    name: /^name:\s*(.+?)\s*$/m.exec(text)?.[1] ?? file,
    crons: [...text.matchAll(/^\s*- cron:\s*'([^']+)'/gm)].flatMap((m) =>
      m[1] ? [m[1]] : []
    ),
    jobs: jobs.map((job) => ({
      id: job.id,
      runsOn: job.runsOn,
      timeoutMinutes: job.timeoutMinutes,
    })),
    shardCap: /^\s*VERIFY_SHARDS:.*\|\|\s*'(\d+)'/m.exec(text)?.[1],
  };
}
