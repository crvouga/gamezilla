// @io-wall-ok filesystem process locale
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  downloadArtifact,
  githubArtifactsApi,
  listArtifacts,
} from './ci-artifacts';
import { isRecord } from './json-narrow';
export const TASK_COSTS_PATH = join(
  import.meta.dirname,
  'verify-task-costs.json'
);

export type TaskCosts = Readonly<Record<string, number>>;

const MAX_DIRECTORY_ENTRIES = 1_000_000;

function isTaskCosts(value: unknown): value is TaskCosts {
  return (
    isRecord(value) &&
    Object.values(value).every((seconds) => typeof seconds === 'number')
  );
}

export function readTaskCosts(): TaskCosts {
  const parsed: unknown = JSON.parse(readFileSync(TASK_COSTS_PATH, 'utf8'));
  if (!isTaskCosts(parsed))
    throw new Error(`${TASK_COSTS_PATH}: expected task ids mapped to seconds`);
  return parsed;
}

export const MEASURED_COSTS_PATH = join(
  import.meta.dirname,
  '../../../.cache/verify-ci/measured-costs.json'
);

export function readScheduleCosts(path = MEASURED_COSTS_PATH): TaskCosts {
  const committed = readTaskCosts();
  if (!existsSync(path)) return committed;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null)
      throw new Error('expected a JSON object of measured seconds');
    const measured = Object.entries(parsed).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === 'number' &&
        Number.isFinite(entry[1]) &&
        entry[1] > 0
    );
    return { ...committed, ...Object.fromEntries(measured) };
  } catch (error) {
    console.warn(`verify-task-costs: ignoring ${path}: ${String(error)}`);
    return committed;
  }
}

export function measuredCosts(
  planned: readonly {
    readonly taskId: string;
    readonly seconds: number;
    readonly durationSource: string;
  }[],
  results: readonly {
    readonly taskId: string;
    readonly passed: boolean;
    readonly cache: string;
    readonly milliseconds: number;
    readonly ranForMs?: number;
  }[]
): Record<string, number> {
  const executed = new Map(
    results
      .filter(
        (result) =>
          result.passed &&
          result.cache !== 'HIT' &&
          Number.isFinite(result.milliseconds) &&
          result.milliseconds > 0
      )
      .map((result) => [
        result.taskId,
        Math.max(1, Math.round(result.milliseconds / 1000)),
      ])
  );
  const outran = new Map(
    results
      .filter(
        (result) =>
          result.ranForMs !== undefined &&
          Number.isFinite(result.ranForMs) &&
          result.ranForMs > 0
      )
      .map((result) => [
        result.taskId,
        Math.max(1, Math.ceil((result.ranForMs ?? 0) / 1000)),
      ])
  );
  const costs: [string, number][] = [];
  for (const task of planned) {
    const lowerBound = outran.get(task.taskId);
    const seconds =
      executed.get(task.taskId) ??
      (lowerBound === undefined
        ? undefined
        : Math.max(lowerBound, task.seconds)) ??
      (task.durationSource === 'history' ? task.seconds : undefined);
    if (seconds !== undefined) costs.push([task.taskId, seconds]);
  }
  return Object.fromEntries(costs.sort(([a], [b]) => a.localeCompare(b)));
}

type SummaryTask = {
  readonly taskId: string;
  readonly cache?: { readonly status?: string } | string | undefined;
  readonly execution?:
    | {
        readonly startTime: number;
        readonly endTime: number;
        readonly exitCode?: number | undefined;
      }
    | undefined;
  readonly milliseconds?: number | undefined;
  readonly passed?: boolean | undefined;
  readonly exitCode?: number | undefined;
};

function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function cacheOf(value: unknown): SummaryTask['cache'] {
  if (typeof value === 'string') return value;
  if (!isRecord(value)) return undefined;
  const status = value['status'];
  return typeof status === 'string' ? { status } : {};
}

function executionOf(value: unknown): SummaryTask['execution'] {
  if (!isRecord(value)) return undefined;
  const startTime = numberOf(value['startTime']);
  const endTime = numberOf(value['endTime']);
  if (startTime === undefined || endTime === undefined) return undefined;
  const exitCode = numberOf(value['exitCode']);
  return exitCode === undefined
    ? { startTime, endTime }
    : { startTime, endTime, exitCode };
}

function summaryTaskOf(value: unknown): SummaryTask[] {
  if (!isRecord(value)) return [];
  const taskId = value['taskId'];
  if (typeof taskId !== 'string') return [];
  const passed = value['passed'];
  return [
    {
      taskId,
      cache: cacheOf(value['cache']),
      execution: executionOf(value['execution']),
      milliseconds: numberOf(value['milliseconds']),
      passed: typeof passed === 'boolean' ? passed : undefined,
      exitCode: numberOf(value['exitCode']),
    },
  ];
}

function summaryTasksOf(summaryJson: string): SummaryTask[] {
  const summary: unknown = JSON.parse(summaryJson);
  const tasks = isRecord(summary) ? summary['tasks'] : undefined;
  if (!Array.isArray(tasks))
    throw new Error('turbo run summary has no tasks array');
  return tasks.flatMap((task: unknown) => summaryTaskOf(task));
}

function failedOrCached(task: SummaryTask): boolean {
  const exitCode = task.exitCode ?? task.execution?.exitCode ?? 0;
  return (
    task.passed === false ||
    exitCode !== 0 ||
    task.cache === 'HIT' ||
    (typeof task.cache === 'object' && task.cache.status === 'HIT')
  );
}

function measuredSeconds(task: SummaryTask): number | undefined {
  if (failedOrCached(task)) return undefined;
  const elapsed =
    task.milliseconds ??
    (task.execution
      ? task.execution.endTime - task.execution.startTime
      : undefined);
  if (elapsed === undefined || !Number.isFinite(elapsed) || elapsed <= 0)
    return undefined;
  return Math.max(1, Math.round(elapsed / 1000));
}

export function costsFromSummary(summaryJson: string): Record<string, number> {
  const costs: Record<string, number> = {};
  for (const task of summaryTasksOf(summaryJson)) {
    const seconds = measuredSeconds(task);
    if (seconds !== undefined) costs[task.taskId] = seconds;
  }
  return Object.fromEntries(
    Object.entries(costs).sort(([a], [b]) => a.localeCompare(b))
  );
}

export function mergeCosts(
  previous: TaskCosts,
  summaries: readonly string[]
): Record<string, number> {
  const measured: Record<string, number> = {};
  for (const summary of summaries) {
    for (const [id, seconds] of Object.entries(costsFromSummary(summary))) {
      measured[id] = Math.max(measured[id] ?? 0, seconds);
    }
  }
  return Object.fromEntries(
    Object.entries({ ...previous, ...measured }).sort(([a], [b]) =>
      a.localeCompare(b)
    )
  );
}

function childPaths(dir: string): string[] {
  return readdirSync(dir).map((name) => join(dir, name));
}

function jsonFiles(dir: string): string[] {
  const out: string[] = [];
  const pending = childPaths(dir).reverse();
  for (let steps = 0; steps < MAX_DIRECTORY_ENTRIES; steps++) {
    const path = pending.pop();
    if (path === undefined) return out;
    if (statSync(path).isDirectory())
      pending.push(...childPaths(path).reverse());
    else if (path.endsWith('.json')) out.push(path);
  }
  throw new Error(
    `verify-task-costs: ${dir} holds more than ${MAX_DIRECTORY_ENTRIES} entries`
  );
}

async function downloadRunSummaries(runId: string): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'verify-costs-'));
  try {
    const api = githubArtifactsApi();
    const names = await listArtifacts({
      api,
      runId,
      prefix: 'verify-ci-details',
    });
    if (!names.length)
      throw new Error(`No verify-ci-details CI artifact in run ${runId}`);
    for (const name of names)
      await downloadArtifact({
        api,
        runId,
        name,
        directory: join(dir, name),
      });
    return jsonFiles(dir)
      .filter((path) => /shard-\d+\.json$/.test(path))
      .map((path) => readFileSync(path, 'utf8'));
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
}

const USAGE = [
  'usage: bun run libs/secrets-server-ts/scripts/secrets-run.ts -- bun run libs/tools-harness-ts/scripts/verify-task-costs.ts --harvest <Verify run id>',
  '       bun run libs/tools-harness-ts/scripts/verify-task-costs.ts --write-costs <turbo run summary.json>…',
].join('\n');

async function summariesForArguments(
  flag: string | undefined,
  rest: readonly string[]
): Promise<readonly string[] | null> {
  const [runId] = rest;
  if (flag === '--harvest' && rest.length === 1 && runId !== undefined)
    return downloadRunSummaries(runId);
  if (flag === '--write-costs' && rest.length > 0)
    return rest.map((path) => readFileSync(path, 'utf8'));
  return null;
}

async function runCli(argv: readonly string[]): Promise<void> {
  const [flag, ...rest] = argv;
  const summaries = await summariesForArguments(flag, rest);
  if (summaries === null) {
    console.error(USAGE);
    process.exit(1);
  }
  if (summaries.length === 0) {
    console.error('verify-task-costs: no turbo run summaries to read');
    process.exit(1);
  }
  const costs = mergeCosts(readTaskCosts(), summaries);
  writeFileSync(TASK_COSTS_PATH, `${JSON.stringify(costs, null, 2)}\n`);
  process.stdout.write(
    `verify-task-costs: ${String(summaries.length)} summaries → ${String(Object.keys(costs).length)} task costs in ${TASK_COSTS_PATH}\n`
  );
}

if (import.meta.main) await runCli(process.argv.slice(2));
