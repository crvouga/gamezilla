import {
  type CiBudgets,
  type StageMatch,
  stageForJob,
  stagesForFile,
} from './ci-budgets';
import { jsonField } from './json-fields';

type Step = {
  readonly id?: string;
  readonly name?: string;
  readonly uses?: string;
  readonly 'continue-on-error'?: unknown;
  readonly env?: Readonly<Record<string, unknown>>;
};

type Job = {
  readonly name?: string;
  readonly 'continue-on-error'?: unknown;
  readonly if?: unknown;
  readonly uses?: string;
  readonly 'timeout-minutes'?: unknown;
  readonly concurrency?: unknown;
  readonly steps?: readonly Step[];
};

type Workflow = {
  readonly concurrency?: unknown;
  readonly jobs?: Readonly<Record<string, Job>>;
};

export type WorkflowSources = Readonly<Record<string, string>>;

function parse(source: string): Workflow {
  return Bun.YAML.parse(source) ?? {};
}

function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value !== 'string') return [];
  return [...value.matchAll(/(?:&&|\|\|)\s*(\d+)/g)].map((m) => Number(m[1]));
}

function timeoutMinutes(job: Job): number[] {
  const value = job['timeout-minutes'];
  const plain = typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isInteger(plain) ? [plain] : numbersIn(value);
}

function concurrencyGroup(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  const group = jsonField(value, 'group');
  return typeof group === 'string' ? group : undefined;
}

function cancelsInProgress(value: unknown): boolean {
  const flag = jsonField(value, 'cancel-in-progress');
  return flag === true || (typeof flag === 'string' && flag !== 'false');
}

const BEST_EFFORT_STEPS: ReadonlySet<string> = new Set([
  'health.yml:Collect alert evidence',
  'verify-full.yml:Build shared prerequisites and warm their cache',
]);

function bestEffortAllowed(file: string, step: Step): boolean {
  return (
    step.uses?.startsWith('actions/upload-artifact@') === true ||
    BEST_EFFORT_STEPS.has(`${file}:${step.name ?? ''}`)
  );
}

const GH_AW_FRAMEWORK_JOBS: ReadonlySet<string> = new Set([
  'activation',
  'pre_activation',
  'conclusion',
]);

function isGhAwLock(file: string, source: string): boolean {
  return file.endsWith('.lock.yml') && source.startsWith('# gh-aw-metadata: ');
}

function maskedFailures(file: string, job: Job, ghAwLock: boolean): string[] {
  if (ghAwLock) return [];
  const own =
    job['continue-on-error'] === undefined
      ? []
      : [`${file}: a job sets continue-on-error`];
  const steps = (job.steps ?? [])
    .filter(
      (step) =>
        step['continue-on-error'] !== undefined &&
        step['continue-on-error'] !== false &&
        !bestEffortAllowed(file, step)
    )
    .map(
      (step) =>
        `${file} step ${step.name ?? step.id ?? '?'}: continue-on-error can turn a failed or timed out step into a pass`
    );
  return [...own, ...steps];
}

function stageSecondsValues(job: Job): number[] {
  return (job.steps ?? []).flatMap((step) => {
    const value = step.env?.['STAGE_SECONDS'];
    if (value === undefined) return [];
    const plain = Number(value);
    return Number.isInteger(plain) ? [plain] : numbersIn(value);
  });
}

function hasAdmission(job: Job): boolean {
  return (job.steps ?? []).some(
    (step) => step.id === 'budget' || step.env?.['STAGE_SECONDS'] !== undefined
  );
}

function timeoutProblems(
  where: string,
  job: Job,
  ceilingMinutes: number,
  allowOmitted = false
): string[] {
  const minutes = timeoutMinutes(job);
  if (minutes.length === 0)
    return allowOmitted
      ? []
      : [`${where}: declare timeout-minutes; the default is 360`];
  return minutes
    .filter((value) => value > ceilingMinutes)
    .map(
      (value) =>
        `${where}: timeout-minutes ${String(value)} exceeds the ${String(ceilingMinutes)} minute stage ceiling`
    );
}

function admissionProblems(where: string, job: Job, stop: number): string[] {
  const short = timeoutMinutes(job).every((value) => value <= 1);
  const missingAdmission =
    hasAdmission(job) || short
      ? []
      : [
          `${where}: check the remaining stage time before doing work (a step with id budget and STAGE_SECONDS)`,
        ];
  const mismatched = stageSecondsValues(job)
    .filter((value) => value !== stop)
    .map(
      (value) =>
        `${where}: STAGE_SECONDS ${String(value)} differs from the stage stop of ${String(stop)}s in ci-budgets.json`
    );
  return [...missingAdmission, ...mismatched];
}

function jobViolations(options: {
  readonly file: string;
  readonly id: string;
  readonly job: Job;
  readonly match: StageMatch;
  readonly ghAwLock: boolean;
}): string[] {
  const { file, id, job, match, ghAwLock } = options;
  const where = `${file} job ${id} (${match.name})`;
  const ceilingMinutes = match.stage.ceilingSeconds / 60;
  const stop = match.stage.stopSeconds;
  const allowOmittedTimeout = ghAwLock && GH_AW_FRAMEWORK_JOBS.has(id);
  return [
    ...(job.uses === undefined
      ? timeoutProblems(where, job, ceilingMinutes, allowOmittedTimeout)
      : []),
    ...(stop !== undefined && job.steps !== undefined
      ? admissionProblems(where, job, stop)
      : []),
  ];
}

function requiredCheckViolations(
  budgets: CiBudgets,
  file: string,
  id: string,
  job: Job
): string[] {
  const name = job.name ?? id;
  if (budgets.requiredChecks[name] !== file) return [];
  return job.if === undefined
    ? []
    : [
        `${file} job ${id}: required check ${name} has an if condition; a skipped required check counts as a pass`,
      ];
}

function concurrencyViolations(
  budgets: CiBudgets,
  file: string,
  id: string,
  job: Job
): string[] {
  const group = concurrencyGroup(job.concurrency);
  const serialized = budgets.throughput.serializedJobs[id];
  const where = `${file} job ${id}`;
  if (serialized !== undefined) {
    const problems: string[] = [];
    if (group !== serialized.concurrencyGroup)
      problems.push(
        `${where}: must serialize in concurrency group ${serialized.concurrencyGroup}`
      );
    if (cancelsInProgress(job.concurrency))
      problems.push(`${where}: a promotion in flight must never be cancelled`);
    return problems;
  }
  const release = stageForJob(budgets, file, id)?.name === 'release';
  if (release && group !== undefined && !/github\.(sha|run_id)/.test(group))
    return [
      `${where}: a release job outside the declared serialized section must not share a concurrency group across commits (${group}); only ${Object.keys(budgets.throughput.serializedJobs).join(', ')} serialize`,
    ];
  return [];
}

function fileViolations(
  budgets: CiBudgets,
  file: string,
  workflow: Workflow,
  ghAwLock: boolean
): string[] {
  const jobs = Object.entries(workflow.jobs ?? {});
  const problems = jobs.flatMap(([id, job]) => {
    const match = stageForJob(budgets, file, id);
    if (match === undefined)
      return [`${file} job ${id}: belongs to no CI stage in ci-budgets.json`];
    return [
      ...jobViolations({ file, id, job, match, ghAwLock }),
      ...requiredCheckViolations(budgets, file, id, job),
      ...concurrencyViolations(budgets, file, id, job),
    ];
  });
  problems.push(
    ...jobs.flatMap(([, job]) => maskedFailures(file, job, ghAwLock))
  );
  const supersedes = stagesForFile(budgets, file).some(
    ({ name }) => name === 'pr'
  );
  if (supersedes && !cancelsInProgress(workflow.concurrency))
    problems.push(`${file}: a newer push must cancel the superseded run`);
  return problems;
}

export function workflowBudgetViolations(
  budgets: CiBudgets,
  sources: WorkflowSources
): string[] {
  const files = Object.keys(sources);
  const unbound = files
    .filter((file) => stagesForFile(budgets, file).length === 0)
    .map((file) => `${file}: belongs to no CI stage in ci-budgets.json`);
  const bound = new Set(
    Object.values(budgets.stages).flatMap((stage) =>
      stage.workflows
        .filter((binding) => binding.platform !== true)
        .map((binding) => binding.file)
    )
  );
  const missing = [...bound]
    .filter((file) => !files.includes(file))
    .map(
      (file) => `${file}: ci-budgets.json names a workflow that does not exist`
    );
  const checked = files
    .filter((file) => stagesForFile(budgets, file).length > 0)
    .flatMap((file) => {
      const source = sources[file] ?? '';
      return fileViolations(
        budgets,
        file,
        parse(source),
        isGhAwLock(file, source)
      );
    });
  return [...unbound, ...missing, ...checked];
}
