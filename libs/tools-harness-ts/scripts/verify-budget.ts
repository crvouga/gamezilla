// @io-wall-ok filesystem environment
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { verificationTimeLimitsEnabled } from '@pkgs/quint-shared-ts/wall';
import { jsonField } from './json-fields';
import {
  profileBudgetSeconds,
  profileDeadlineSeconds,
  suiteTaskBudgetSeconds,
} from './verify-profile';

export const DEFAULT_TASK_BUDGET_SECONDS = 300;

export const TASK_BUDGET_SECONDS: Readonly<Record<string, number>> = {
  '@pkgs/sql-client-postgres#test:contract': 600,
  '@pkgs/db-schema-postgres#test:contract': 600,
  '@pkgs/db-indexes-postgres#test:contract': 600,
  '@pkgs/kv-postgres#test:contract': 600,
  '@pkgs/object-store-s3#test:contract': 600,
  '@apps/product-ts#health': 720,
  '@libs/games-harness-ts#test:spec:2': 420,
};

export const SLOW_RUNNER_MULTIPLIER = 2;

export const DEFAULT_RUN_DEADLINE_SECONDS = 600;

export const CI_RUN_DEADLINE_SECONDS = 480;

export const WARM_RUN_DEADLINE_SECONDS = 270;

export const WARM_RUNNER_MIN_CPUS = 16;

export const DEADLINE_FLUSH_MS = 15_000;

export const HEALTH_RUN_DEADLINE_SECONDS = 1800;

export const RUN_DEADLINE_ENV = 'VERIFY_DEADLINE_SECONDS';

export function taskBudgetSeconds(
  taskId: string,
  slowRunner: boolean,
  env: NodeJS.ProcessEnv = process.env
): number {
  if (!verificationTimeLimitsEnabled(env)) return Number.POSITIVE_INFINITY;
  const suite = suiteTaskBudgetSeconds(taskId);
  if (suite !== null) return suite;
  const base = Object.hasOwn(TASK_BUDGET_SECONDS, taskId)
    ? (TASK_BUDGET_SECONDS[taskId] ?? DEFAULT_TASK_BUDGET_SECONDS)
    : DEFAULT_TASK_BUDGET_SECONDS;
  return profileBudgetSeconds(
    slowRunner ? base * SLOW_RUNNER_MULTIPLIER : base,
    env
  );
}

export type RunDeadlineOptions = {
  readonly isHealth?: boolean;
  readonly slowRunner: boolean;
  readonly warmRunner?: boolean;
};

export function slowCiRunner(ci: boolean, cpus: number): boolean {
  return ci && cpus < WARM_RUNNER_MIN_CPUS;
}

export function resolveRunDeadlineSeconds(
  env: NodeJS.ProcessEnv,
  options: RunDeadlineOptions
): number {
  if (!verificationTimeLimitsEnabled(env)) return Number.POSITIVE_INFINITY;
  const override = Number.parseInt(env[RUN_DEADLINE_ENV]?.trim() ?? '', 10);
  if (Number.isInteger(override) && override > 0) return override;
  if (options.isHealth === true) return HEALTH_RUN_DEADLINE_SECONDS;
  const profile = profileDeadlineSeconds(
    env,
    options.slowRunner || options.warmRunner === true
  );
  if (profile !== null) return profile;
  if (options.warmRunner === true) return WARM_RUN_DEADLINE_SECONDS;
  return options.slowRunner
    ? CI_RUN_DEADLINE_SECONDS
    : DEFAULT_RUN_DEADLINE_SECONDS;
}

export function gateExitCode(input: {
  readonly deadlineHit: boolean;
  readonly signal: NodeJS.Signals | null;
  readonly code: number | null;
}): number {
  if (input.deadlineHit || input.signal !== null) return 124;
  return input.code ?? 1;
}

export type RunSummary = { readonly tasks?: readonly unknown[] };

function runSummaryOf(value: unknown): RunSummary {
  const tasks = jsonField(value, 'tasks');
  return Array.isArray(tasks) ? { tasks } : {};
}

export type TaskOverrun = {
  readonly taskId: string;
  readonly seconds: number;
  readonly budgetSeconds: number;
};

function executedSeconds(task: unknown): number | null {
  if (jsonField(jsonField(task, 'cache'), 'status') === 'HIT') return null;
  const execution = jsonField(task, 'execution');
  const start = jsonField(execution, 'startTime');
  const end = jsonField(execution, 'endTime');
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  if (end < start) return null;
  return Math.round((end - start) / 1000);
}

export function findBudgetOverruns(
  summary: RunSummary,
  slowRunner: boolean,
  env: NodeJS.ProcessEnv = process.env
): readonly TaskOverrun[] {
  const overruns: TaskOverrun[] = [];
  for (const task of summary.tasks ?? []) {
    const taskId = jsonField(task, 'taskId');
    if (typeof taskId !== 'string') continue;
    const seconds = executedSeconds(task);
    if (seconds === null) continue;
    const budgetSeconds = taskBudgetSeconds(taskId, slowRunner, env);
    if (seconds <= budgetSeconds) continue;
    overruns.push({ taskId, seconds, budgetSeconds });
  }
  return overruns.sort((a, b) => b.seconds - a.seconds);
}

export function slowestExecuted(
  summary: RunSummary,
  limit: number
): readonly TaskOverrun[] {
  const rows: TaskOverrun[] = [];
  for (const task of summary.tasks ?? []) {
    const taskId = jsonField(task, 'taskId');
    if (typeof taskId !== 'string') continue;
    const seconds = executedSeconds(task);
    if (seconds === null) continue;
    rows.push({ taskId, seconds, budgetSeconds: 0 });
  }
  return rows.sort((a, b) => b.seconds - a.seconds).slice(0, limit);
}

export function formatBudgetOverruns(overruns: readonly TaskOverrun[]): string {
  const lines = overruns.map(
    (o) =>
      `  ${o.taskId} took ${String(o.seconds)}s (budget ${String(o.budgetSeconds)}s)`
  );
  return [
    `verify-budget: ${String(overruns.length)} task(s) over budget:`,
    ...lines,
    'Make the task faster (split it, cache it, shrink its inputs), or raise its',
    'entry in libs/tools-harness-ts/scripts/verify-budget.ts with the measurement behind it.',
  ].join('\n');
}

export function readLatestRunSummary(repoRoot: string): RunSummary | null {
  const dir = join(repoRoot, '.turbo', 'runs');
  let names: readonly string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.json'));
  } catch {
    return null;
  }
  let newest: { path: string; mtimeMs: number } | null = null;
  for (const name of names) {
    const path = join(dir, name);
    const mtimeMs = statSync(path).mtimeMs;
    if (newest === null || mtimeMs > newest.mtimeMs) newest = { path, mtimeMs };
  }
  if (newest === null) return null;
  try {
    return runSummaryOf(JSON.parse(readFileSync(newest.path, 'utf8')));
  } catch {
    return null;
  }
}
