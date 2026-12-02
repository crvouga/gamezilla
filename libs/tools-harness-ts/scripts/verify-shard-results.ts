import { present } from '@pkgs/assert-root-shared-ts/present';
import { isJsonRecord, jsonField, jsonString } from './json-fields';
import type { readLatestRunSummary } from './verify-budget';
import { findBudgetOverruns, formatBudgetOverruns } from './verify-budget';
import { redactSecrets } from './verify-shard-stream';
import type { VerifyPlan } from './verify-shards';
import { validateShardResult } from './verify-shards';

export type Result = {
  taskId: string;
  hash: string;
  passed: boolean;
  cache: string;
  milliseconds: number;
  exitCode: number;
  interrupted?: boolean;
  ranForMs?: number;
};

export type RunningTask = { readonly taskId: string; readonly seconds: number };

export function completeResults(
  tasks: VerifyPlan['tasks'],
  results: readonly Result[],
  status: number,
  running: readonly RunningTask[] = []
): Result[] {
  const seen = new Set(results.map((result) => result.taskId));
  const ranFor = new Map(
    running.map((task) => [task.taskId, Math.round(task.seconds * 1000)])
  );
  return [
    ...results,
    ...tasks
      .filter((task) => !seen.has(task.taskId))
      .map((task) => {
        const ranForMs = ranFor.get(task.taskId);
        return {
          taskId: task.taskId,
          hash: task.hash,
          passed: false,
          cache: 'MISS',
          milliseconds: 0,
          exitCode: status || 1,
          interrupted: true,
          ...(ranForMs === undefined ? {} : { ranForMs }),
        };
      }),
  ];
}
function reportOverruns(
  summary: ReturnType<typeof readLatestRunSummary>
): string {
  if (!summary) return '';
  const overruns = findBudgetOverruns(summary, true);
  if (overruns.length === 0) return '';
  const text = formatBudgetOverruns(overruns);
  console.error(text);
  return text;
}

type ExecutedTask = {
  readonly taskId: string;
  readonly hash: string;
  readonly cache: { readonly status: string };
  readonly execution?: {
    readonly exitCode?: number;
    readonly startTime: number;
    readonly endTime: number;
  } | null;
};

function isExecution(value: unknown): boolean {
  return (
    isJsonRecord(value) &&
    typeof value['startTime'] === 'number' &&
    typeof value['endTime'] === 'number' &&
    (value['exitCode'] === undefined || typeof value['exitCode'] === 'number')
  );
}

function isExecutedTask(value: unknown): value is ExecutedTask {
  return (
    isJsonRecord(value) &&
    typeof value['taskId'] === 'string' &&
    typeof value['hash'] === 'string' &&
    isJsonRecord(value['cache']) &&
    typeof value['cache']['status'] === 'string' &&
    (value['execution'] === undefined ||
      value['execution'] === null ||
      isExecution(value['execution']))
  );
}

function executedTaskOf(value: unknown): ExecutedTask {
  if (isExecutedTask(value)) return value;
  throw new TypeError('a run summary task lacks its id, hash or cache status');
}

function millisecondsOf(task: ExecutedTask): number {
  return task.execution ? task.execution.endTime - task.execution.startTime : 0;
}

function exitCodeOf(task: ExecutedTask, passed: boolean): number {
  return task.execution?.exitCode ?? (passed ? 0 : 1);
}

function resultOf(task: ExecutedTask): Result {
  const passed = task.cache.status === 'HIT' || task.execution?.exitCode === 0;
  return {
    taskId: task.taskId,
    hash: task.hash,
    passed,
    cache: task.cache.status,
    milliseconds: millisecondsOf(task),
    exitCode: exitCodeOf(task, passed),
  };
}

function taskIdOf(item: unknown): string | undefined {
  return jsonString(jsonField(item, 'taskId'));
}

function hitResults(
  shard: VerifyPlan['shards'][number],
  summary: ReturnType<typeof readLatestRunSummary>
): Result[] {
  return shard.tasks
    .filter(
      (task) =>
        task.hit &&
        !summary?.tasks?.some((item) => taskIdOf(item) === task.taskId)
    )
    .map((task) => ({
      taskId: task.taskId,
      hash: task.hash,
      passed: true,
      cache: 'HIT',
      milliseconds: 0,
      exitCode: 0,
    }));
}

function checkExternalTask(
  plan: VerifyPlan,
  needed: ReadonlySet<string>,
  task: ExecutedTask
): void {
  const external = plan.tasks.find(
    (expected) => expected.taskId === task.taskId
  );
  if (
    external &&
    (!needed.has(task.taskId) ||
      external.hash !== task.hash ||
      task.cache.status !== 'HIT')
  )
    throw new Error(
      `Unexpected execution or changed prerequisite: ${task.taskId}`
    );
}

function reportFailure(
  shard: VerifyPlan['shards'][number],
  task: ExecutedTask,
  result: Result,
  env: NodeJS.ProcessEnv
): void {
  const command = present(
    shard.tasks.find((expected) => expected.taskId === task.taskId),
    'shard.tasks.find((t) => t.taskId === task.taskId)'
  ).command;
  console.error(
    redactSecrets(
      `FAILED ${task.taskId}; command: ${command}; exit code ${task.execution?.exitCode ?? 'missing'}; elapsed ${(result.milliseconds / 1000).toFixed(3)}s`,
      env
    )
  );
}

function executedResults(args: {
  plan: VerifyPlan;
  shard: VerifyPlan['shards'][number];
  summary: ReturnType<typeof readLatestRunSummary>;
  needed: ReadonlySet<string>;
  env: NodeJS.ProcessEnv;
  onComplete: ((line: string) => void) | undefined;
}): Result[] {
  const results: Result[] = [];
  for (const item of args.summary?.tasks ?? []) {
    const task = executedTaskOf(item);
    if (!args.shard.tasks.some((expected) => expected.taskId === task.taskId)) {
      checkExternalTask(args.plan, args.needed, task);
      continue;
    }
    const result = resultOf(task);
    args.onComplete?.(
      `COMPLETE ${task.taskId}; exit: ${result.exitCode}; elapsed: ${(result.milliseconds / 1000).toFixed(3)}s; cache: ${result.cache}`
    );
    results.push(result);
    if (!result.passed) reportFailure(args.shard, task, result, args.env);
  }
  return results;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function checkedVerdict(
  shard: VerifyPlan['shards'][number],
  complete: readonly Result[],
  status: number
): number {
  try {
    validateShardResult(shard, complete);
    return status;
  } catch (error) {
    console.error(`Shard result check: ${errorText(error)}`);
    return status || 1;
  }
}

export function collectResults(args: {
  plan: VerifyPlan;
  shard: VerifyPlan['shards'][number];
  summary: ReturnType<typeof readLatestRunSummary>;
  needed: ReadonlySet<string>;
  status: number;
  env: NodeJS.ProcessEnv;
  running?: readonly RunningTask[];
  onComplete?: (line: string) => void;
}): { results: Result[]; verdict: number; budgetOverruns: string } {
  const { plan, shard, summary, needed, status, env, onComplete } = args;
  const results = [
    ...hitResults(shard, summary),
    ...executedResults({ plan, shard, summary, needed, env, onComplete }),
  ];
  const complete = completeResults(shard.tasks, results, status, args.running);
  const checked = checkedVerdict(shard, complete, status);
  const budgetOverruns = reportOverruns(summary);
  return {
    results: complete,
    verdict: budgetOverruns ? 1 : checked,
    budgetOverruns,
  };
}
