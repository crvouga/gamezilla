import {
  type CiBudgets,
  type StageBudget,
  stageForRun,
  workflowFileName,
} from './ci-budgets';

export const ACTIVE_STATUSES = [
  'queued',
  'in_progress',
  'waiting',
  'requested',
  'pending',
] as const;

export const FORCE_CANCEL_AFTER_SECONDS = 120;

export type RunSnapshot = {
  readonly id: number;
  readonly path: string;
  readonly event: string;
  readonly displayTitle: string;
  readonly status: string;
  readonly createdAt: string;
  readonly url: string;
};

export type StepSnapshot = {
  readonly name: string;
  readonly status: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
};

export type JobSnapshot = {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly steps: readonly StepSnapshot[];
};

export type WatchdogAction =
  | 'cancel'
  | 'force-cancel'
  | 'report'
  | 'recovering'
  | 'stopping'
  | 'blocked'
  | 'unbudgeted';

export type Breach = {
  readonly run: RunSnapshot;
  readonly stage: string;
  readonly ceilingSeconds: number;
  readonly elapsedSeconds: number;
  readonly cancelOnBreach: boolean;
};

export function epochSeconds(timestamp: string): number {
  return Math.floor(Date.parse(timestamp) / 1000);
}

export function runFile(run: RunSnapshot): string {
  return workflowFileName(run.path.split('@')[0] ?? run.path);
}

export function findBreaches(
  budgets: CiBudgets,
  runs: readonly RunSnapshot[],
  nowSeconds: number
): {
  readonly breaches: readonly Breach[];
  readonly unbudgeted: readonly RunSnapshot[];
} {
  const breaches: Breach[] = [];
  const unbudgeted: RunSnapshot[] = [];
  for (const run of runs) {
    const match = stageForRun(budgets, {
      file: runFile(run),
      displayTitle: run.displayTitle,
    });
    if (match === undefined) {
      unbudgeted.push(run);
      continue;
    }
    const elapsedSeconds = nowSeconds - epochSeconds(run.createdAt);
    if (elapsedSeconds > match.stage.ceilingSeconds)
      breaches.push({
        run,
        stage: match.name,
        ceilingSeconds: match.stage.ceilingSeconds,
        elapsedSeconds,
        cancelOnBreach: match.stage.cancelOnBreach,
      });
  }
  return { breaches, unbudgeted };
}

function stageOf(budgets: CiBudgets, breach: Breach): StageBudget | undefined {
  return budgets.stages[breach.stage];
}

function isStoppingItself(
  stopSeconds: number | undefined,
  breach: Breach,
  jobs: readonly JobSnapshot[]
): boolean {
  if (stopSeconds === undefined) return false;
  if (
    breach.elapsedSeconds >
    breach.ceilingSeconds + FORCE_CANCEL_AFTER_SECONDS
  )
    return false;
  const deadline = epochSeconds(breach.run.createdAt) + stopSeconds;
  return (
    jobs.some((job) => job.conclusion === 'failure') &&
    jobs.every(
      (job) =>
        job.status !== 'in_progress' ||
        (job.startedAt !== null && epochSeconds(job.startedAt) >= deadline)
    )
  );
}

export function decideAction(
  budgets: CiBudgets,
  breach: Breach,
  jobs: readonly JobSnapshot[]
): WatchdogAction {
  const recovery = stageOf(budgets, breach)?.recoveryJobs ?? [];
  const recovering = jobs.some(
    (job) => job.status !== 'completed' && recovery.includes(job.name)
  );
  if (recovering) return 'recovering';
  if (!breach.cancelOnBreach) return 'report';
  if (isStoppingItself(stageOf(budgets, breach)?.stopSeconds, breach, jobs))
    return 'stopping';
  const forceable = stageOf(budgets, breach)?.forceCancel !== false;
  return forceable &&
    breach.elapsedSeconds > breach.ceilingSeconds + FORCE_CANCEL_AFTER_SECONDS
    ? 'force-cancel'
    : 'cancel';
}

type JobTiming = {
  readonly name: string;
  readonly queued: number;
  readonly running: number;
  readonly state: string;
};

function jobTiming(job: JobSnapshot, nowSeconds: number): JobTiming {
  const created = epochSeconds(job.createdAt);
  const started = job.startedAt === null ? null : epochSeconds(job.startedAt);
  const ended =
    job.completedAt === null ? nowSeconds : epochSeconds(job.completedAt);
  return {
    name: job.name,
    queued: Math.max(0, (started ?? nowSeconds) - created),
    running: started === null ? 0 : Math.max(0, ended - started),
    state: job.conclusion ?? job.status,
  };
}

function runningStep(job: JobSnapshot): string | undefined {
  return job.steps.find((step) => step.status === 'in_progress')?.name;
}

function workflowQueueSeconds(
  breach: Breach,
  jobs: readonly JobSnapshot[]
): number {
  const earliestJobCreated = Math.min(
    ...jobs.map((job) => epochSeconds(job.createdAt))
  );
  return Math.max(0, earliestJobCreated - epochSeconds(breach.run.createdAt));
}

export function classifyBottleneck(
  breach: Breach,
  jobs: readonly JobSnapshot[],
  nowSeconds: number
): string {
  if (jobs.length === 0)
    return 'no job was ever created: the run is stuck before scheduling (GitHub admission or concurrency queue)';
  const workflowQueued = workflowQueueSeconds(breach, jobs);
  if (workflowQueued * 2 >= breach.elapsedSeconds)
    return `queueing: workflow waited ${String(workflowQueued)}s before its first job was created (concurrency queue or GitHub admission)`;
  const timings = jobs.map((job) => jobTiming(job, nowSeconds));
  const slowestQueue = [...timings].sort((a, b) => b.queued - a.queued)[0];
  const slowestRun = [...timings].sort((a, b) => b.running - a.running)[0];
  if (
    slowestQueue !== undefined &&
    slowestQueue.queued * 2 >= breach.elapsedSeconds
  )
    return `queueing: ${slowestQueue.name} waited ${String(slowestQueue.queued)}s for a runner or concurrency slot`;
  if (
    slowestRun !== undefined &&
    slowestRun.running * 2 >= breach.elapsedSeconds
  ) {
    const job = jobs.find((entry) => entry.name === slowestRun.name);
    const step = job === undefined ? undefined : runningStep(job);
    return `execution: ${slowestRun.name} ran ${String(slowestRun.running)}s${step === undefined ? '' : ` and is in step "${step}"`}`;
  }
  return 'orchestration: no single job accounts for half of the elapsed time (serial jobs, setup or dependency restore)';
}

export function diagnostics(
  breach: Breach,
  jobs: readonly JobSnapshot[],
  nowSeconds: number
): readonly string[] {
  const timings = jobs
    .map((job) => jobTiming(job, nowSeconds))
    .sort((a, b) => b.queued + b.running - (a.queued + a.running));
  return [
    `Bottleneck: ${classifyBottleneck(breach, jobs, nowSeconds)}`,
    ...timings.map(
      (timing) =>
        `- ${timing.name}: queued ${String(timing.queued)}s, ran ${String(timing.running)}s (${timing.state})`
    ),
  ];
}

export function violationMarkdown(
  breach: Breach,
  action: WatchdogAction,
  lines: readonly string[]
): string {
  return [
    `### ${breach.stage} exceeded its ${String(breach.ceilingSeconds)}s ceiling`,
    '',
    `Run: ${breach.run.url}`,
    `Elapsed since this attempt started: ${String(breach.elapsedSeconds)}s (${breach.run.status})`,
    `Action: ${action}`,
    '',
    ...lines,
    '',
    'A budget violation is an engineering defect. Fix the bottleneck above; never raise the budget.',
  ].join('\n');
}

export function failsWatchdog(action: WatchdogAction): boolean {
  return (
    action === 'cancel' || action === 'force-cancel' || action === 'unbudgeted'
  );
}
