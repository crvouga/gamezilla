import {
  type Guard,
  isArrayValue,
  isBoolean,
  isString,
  objectOf,
  optional,
  parseChecked,
  recordOf,
} from './checked-shape';

export type SecondsRange = {
  readonly min: number;
  readonly max: number;
};

export type WorkflowBinding = {
  readonly file: string;
  readonly titles?: readonly string[];
  readonly jobs?: readonly string[];
  readonly reusable?: boolean;
  readonly platform?: boolean;
};

export type JobAdmission = {
  readonly beforeSetup: number;
  readonly beforeProduction?: number;
};

export type StageBudget = {
  readonly targetSeconds: SecondsRange;
  readonly ceilingSeconds: number;
  readonly stopSeconds?: number;
  readonly cancelOnBreach: boolean;
  readonly forceCancel?: boolean;
  readonly minimumRemainingSeconds?: Readonly<Record<string, JobAdmission>>;
  readonly recoveryJobs?: readonly string[];
  readonly workflows: readonly WorkflowBinding[];
};

export type SerializedJob = {
  readonly concurrencyGroup: string;
  readonly budgetSeconds: number;
  readonly exceptional?: boolean;
};

export type ThroughputBudget = {
  readonly requiredDeploymentsPerDay: number;
  readonly burstDeploymentsPerHour: number;
  readonly maxUtilization: number;
  readonly maxQueueWaitSeconds: number;
  readonly rollbackSeconds: number;
  readonly serializedJobs: Readonly<Record<string, SerializedJob>>;
};

export type CiBudgets = {
  readonly requiredChecks: Readonly<Record<string, string>>;
  readonly mandatedMaxSeconds: Readonly<Record<string, number>>;
  readonly stages: Readonly<Record<string, StageBudget>>;
  readonly throughput: ThroughputBudget;
};

export type RunIdentity = {
  readonly file: string;
  readonly displayTitle: string;
};

export type StageMatch = {
  readonly name: string;
  readonly stage: StageBudget;
};

export const SECONDS_PER_DAY = 86_400;

export const MANDATED_MAX_SECONDS: Readonly<Record<string, number>> = {
  pr: 120,
  release: 300,
  nightly: 3600,
};

export const MANDATED_DEPLOYMENTS_PER_DAY = 500;

export const MANDATED_ROLLBACK_SECONDS = 30;

export const BUDGETS_PATH = 'libs/tools-harness-ts/ci-budgets.json';

const isNumber: Guard<number> = (value): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function mutableArrayOf<T>(item: Guard<T>): Guard<T[]> {
  return (value): value is T[] =>
    isArrayValue(value) && value.every((entry) => item(entry));
}

const secondsRangeGuard = objectOf({ min: isNumber, max: isNumber });

const workflowBindingGuard = objectOf({
  file: isString,
  titles: optional(mutableArrayOf(isString)),
  jobs: optional(mutableArrayOf(isString)),
  reusable: optional(isBoolean),
  platform: optional(isBoolean),
});

const jobAdmissionGuard = objectOf({
  beforeSetup: isNumber,
  beforeProduction: optional(isNumber),
});

const stageBudgetGuard = objectOf({
  targetSeconds: secondsRangeGuard,
  ceilingSeconds: isNumber,
  stopSeconds: optional(isNumber),
  cancelOnBreach: isBoolean,
  forceCancel: optional(isBoolean),
  minimumRemainingSeconds: optional(recordOf(jobAdmissionGuard)),
  recoveryJobs: optional(mutableArrayOf(isString)),
  workflows: mutableArrayOf(workflowBindingGuard),
});

const serializedJobGuard = objectOf({
  concurrencyGroup: isString,
  budgetSeconds: isNumber,
  exceptional: optional(isBoolean),
});

const throughputGuard = objectOf({
  requiredDeploymentsPerDay: isNumber,
  burstDeploymentsPerHour: isNumber,
  maxUtilization: isNumber,
  maxQueueWaitSeconds: isNumber,
  rollbackSeconds: isNumber,
  serializedJobs: recordOf(serializedJobGuard),
});

// Parsed budgets are fresh objects owned by the caller, so the guard yields
// mutable arrays; that type is assignable to the readonly CiBudgets.
export const ciBudgetsGuard = objectOf({
  requiredChecks: recordOf(isString),
  mandatedMaxSeconds: recordOf(isNumber),
  stages: recordOf(stageBudgetGuard),
  throughput: throughputGuard,
});

export function parseCiBudgets(text: string): CiBudgets {
  return parseChecked(ciBudgetsGuard, text, BUDGETS_PATH);
}

export function workflowFileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function stagesForFile(
  budgets: CiBudgets,
  file: string
): readonly StageMatch[] {
  return Object.entries(budgets.stages)
    .filter(([, stage]) =>
      stage.workflows.some((binding) => binding.file === file)
    )
    .map(([name, stage]) => ({ name, stage }));
}

function titleMatches(binding: WorkflowBinding, displayTitle: string): boolean {
  return (
    binding.titles === undefined ||
    binding.titles.some((title) => displayTitle.startsWith(title))
  );
}

export function stageForRun(
  budgets: CiBudgets,
  run: RunIdentity
): StageMatch | undefined {
  return Object.entries(budgets.stages)
    .map(([name, stage]) => ({ name, stage }))
    .find(({ stage }) =>
      stage.workflows.some(
        (binding) =>
          binding.file === run.file && titleMatches(binding, run.displayTitle)
      )
    );
}

export function stageForJob(
  budgets: CiBudgets,
  file: string,
  job: string
): StageMatch | undefined {
  return stagesForFile(budgets, file).find(({ stage }) =>
    stage.workflows.some(
      (binding) =>
        binding.file === file &&
        (binding.jobs === undefined || binding.jobs.includes(job))
    )
  );
}

function stageInvariants(name: string, stage: StageBudget): string[] {
  const problems: string[] = [];
  const { min, max } = stage.targetSeconds;
  if (!(min > 0 && min <= max))
    problems.push(`${name}: target range is invalid`);
  if (max > stage.ceilingSeconds)
    problems.push(`${name}: target exceeds the ceiling`);
  if (stage.stopSeconds !== undefined) {
    if (stage.stopSeconds >= stage.ceilingSeconds)
      problems.push(
        `${name}: commands must stop before the ceiling so GitHub can publish the verdict`
      );
    if (stage.stopSeconds <= 0) problems.push(`${name}: stop must be positive`);
  }
  if (stage.workflows.length === 0)
    problems.push(`${name}: a stage needs at least one workflow`);
  return problems;
}

function mandatedInvariants(budgets: CiBudgets): string[] {
  return Object.entries(MANDATED_MAX_SECONDS).flatMap(([name, mandated]) => {
    const problems: string[] = [];
    const stage = budgets.stages[name];
    if (budgets.mandatedMaxSeconds[name] !== mandated)
      problems.push(
        `${name}: mandatedMaxSeconds must stay ${String(mandated)}`
      );
    if (stage === undefined) problems.push(`${name}: the stage is missing`);
    else if (stage.ceilingSeconds > mandated)
      problems.push(
        `${name}: ceiling ${String(stage.ceilingSeconds)}s exceeds the mandated ${String(mandated)}s`
      );
    return problems;
  });
}

function sharesAny(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined
): boolean {
  if (left === undefined || right === undefined) return true;
  return left.some((entry) => right.includes(entry));
}

function bindingInvariants(budgets: CiBudgets): string[] {
  const bindings = Object.entries(budgets.stages).flatMap(([name, stage]) =>
    stage.workflows.map((binding) => ({ name, binding }))
  );
  const problems: string[] = [];
  bindings.forEach((left, index) => {
    for (const right of bindings.slice(index + 1)) {
      if (
        left.name !== right.name &&
        left.binding.file === right.binding.file &&
        sharesAny(left.binding.titles, right.binding.titles) &&
        sharesAny(left.binding.jobs, right.binding.jobs)
      )
        problems.push(
          `${left.binding.file} belongs to both ${left.name} and ${right.name}`
        );
    }
  });
  return problems;
}

function throughputInvariants(budgets: CiBudgets): string[] {
  const t = budgets.throughput;
  const problems: string[] = [];
  if (t.requiredDeploymentsPerDay < MANDATED_DEPLOYMENTS_PER_DAY)
    problems.push(
      `throughput must support ${String(MANDATED_DEPLOYMENTS_PER_DAY)} deployments per day`
    );
  if (t.rollbackSeconds > MANDATED_ROLLBACK_SECONDS)
    problems.push(
      `rollback must complete within ${String(MANDATED_ROLLBACK_SECONDS)}s`
    );
  if (!(t.maxUtilization > 0 && t.maxUtilization <= 0.5))
    problems.push('serialized capacity may be at most 50% utilized');
  return problems;
}

export function budgetInvariantViolations(budgets: CiBudgets): string[] {
  return [
    ...Object.entries(budgets.stages).flatMap(([name, stage]) =>
      stageInvariants(name, stage)
    ),
    ...mandatedInvariants(budgets),
    ...bindingInvariants(budgets),
    ...throughputInvariants(budgets),
  ];
}

function tightened(
  label: string,
  base: number | undefined,
  head: number | undefined
): string[] {
  if (base === undefined) return [];
  if (head === undefined)
    return [`${label} was removed; a budget cannot be dropped`];
  return head > base
    ? [`${label} rose from ${String(base)} to ${String(head)}`]
    : [];
}

function raised(
  label: string,
  base: number | undefined,
  head: number | undefined
): string[] {
  if (base === undefined) return [];
  if (head === undefined)
    return [`${label} was removed; a requirement cannot be dropped`];
  return head < base
    ? [`${label} fell from ${String(base)} to ${String(head)}`]
    : [];
}

function stageLoosening(
  name: string,
  base: StageBudget,
  head: StageBudget | undefined
): string[] {
  if (head === undefined) return [`stage ${name} was removed`];
  const baseFiles = base.workflows.map((binding) => binding.file);
  const headFiles = new Set(head.workflows.map((binding) => binding.file));
  return [
    ...tightened(`${name} ceiling`, base.ceilingSeconds, head.ceilingSeconds),
    ...tightened(`${name} stop`, base.stopSeconds, head.stopSeconds),
    ...tightened(
      `${name} target maximum`,
      base.targetSeconds.max,
      head.targetSeconds.max
    ),
    ...baseFiles
      .filter((file) => !headFiles.has(file))
      .map((file) => `${name} no longer covers ${file}`),
    ...(base.cancelOnBreach && !head.cancelOnBreach
      ? [`${name} no longer cancels a run that breaches its ceiling`]
      : []),
    ...(base.forceCancel !== false && head.forceCancel === false
      ? [`${name} no longer force-cancels a stalled run`]
      : []),
  ];
}

function throughputLoosening(base: CiBudgets, head: CiBudgets): string[] {
  const b = base.throughput;
  const h = head.throughput;
  return [
    ...raised(
      'requiredDeploymentsPerDay',
      b.requiredDeploymentsPerDay,
      h.requiredDeploymentsPerDay
    ),
    ...raised(
      'burstDeploymentsPerHour',
      b.burstDeploymentsPerHour,
      h.burstDeploymentsPerHour
    ),
    ...tightened('maxUtilization', b.maxUtilization, h.maxUtilization),
    ...tightened(
      'maxQueueWaitSeconds',
      b.maxQueueWaitSeconds,
      h.maxQueueWaitSeconds
    ),
    ...tightened('rollbackSeconds', b.rollbackSeconds, h.rollbackSeconds),
    ...Object.entries(b.serializedJobs).flatMap(([job, serialized]) =>
      tightened(
        `${job} serialized budget`,
        serialized.budgetSeconds,
        h.serializedJobs[job]?.budgetSeconds
      )
    ),
  ];
}

export function looseningViolations(
  base: CiBudgets,
  head: CiBudgets
): string[] {
  return [
    ...Object.entries(base.stages).flatMap(([name, stage]) =>
      stageLoosening(name, stage, head.stages[name])
    ),
    ...Object.entries(base.mandatedMaxSeconds).flatMap(([name, seconds]) =>
      tightened(
        `mandated ${name} maximum`,
        seconds,
        head.mandatedMaxSeconds[name]
      )
    ),
    ...throughputLoosening(base, head),
    ...Object.entries(base.requiredChecks)
      .filter(([check, file]) => head.requiredChecks[check] !== file)
      .map(([check]) => `required check ${check} was removed or moved`),
  ];
}
