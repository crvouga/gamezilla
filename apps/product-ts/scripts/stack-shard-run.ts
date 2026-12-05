// @io-wall-ok filesystem process
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { nightlyShard } from './nightly-shard';
import { REPO_ROOT, runSpecProcess, specPackageDirs } from './spec-suites';
import type { PartitionChoice, StackRun } from './stack-shards';
import {
  choosePartition,
  partitionCount,
  planStackShards,
  readStackPackages,
  runArgs,
  stackRuns,
} from './stack-shards';

const RECORD_PATH = join(
  import.meta.dirname,
  '../.cache/stack-shard/shard.json'
);

type RunRecord = {
  readonly dir: string;
  readonly part: string | null;
  readonly expectedSeconds: number;
  readonly measuredSeconds: number | null;
  readonly exitCode: number | null;
};

export type PartitionPlan = {
  readonly partition: number | null;
  readonly partitions: number;
  readonly night: number | null;
  readonly runs: readonly StackRun[];
  readonly expectedSeconds: number;
  readonly coverage: string;
};

function label(run: StackRun): string {
  const part = runArgs(run).join(' ');
  return `${run.dir}${part === '' ? '' : ` ${part}`} (~${String(run.seconds)} s)`;
}

function pending(run: StackRun): RunRecord {
  return {
    dir: run.dir,
    part: runArgs(run)[1] ?? null,
    expectedSeconds: run.seconds,
    measuredSeconds: null,
    exitCode: null,
  };
}

function rerun(partition: number): string {
  return `\`gh workflow run verify-nightly.yml -f group=browser -f browser-partition=${String(partition)}\``;
}

function coverageOf(
  choice: { readonly partition: number | null; readonly night: number | null },
  partitions: number,
  runners: number
): string {
  const { partition, night } = choice;
  const of = `of ${String(partitions)}`;
  if (partition === null)
    return `This browser runner has no partition: the suite has only ${String(partitions)}.`;
  if (night === null)
    return `Browser partition ${String(partition)} ${of}, named by hand. Rerun it with ${rerun(partition)}.`;
  const tonight = Math.min(runners, partitions);
  const nights = Math.ceil(partitions / runners);
  return `Browser partition ${String(partition)} ${of} (UTC day ${String(night)}). A night runs ${String(tonight)} ${of} partitions, not the whole suite: every partition runs once in ${String(nights)} nights. Rerun this one with ${rerun(partition)}.`;
}

type PartitionInput = Parameters<typeof choosePartition>[0];

function isWholeSuite(input: PartitionInput): boolean {
  const named = input.partition?.trim() ?? '';
  return named === '' && choosePartition(input, 1).kind === 'whole';
}

function shardAt(
  plan: ReturnType<typeof planStackShards>,
  index: number | null
): { readonly runs: readonly StackRun[]; readonly seconds: number } {
  if (index === null) return { runs: [], seconds: 0 };
  return { runs: plan.shards[index] ?? [], seconds: plan.loads[index] ?? 0 };
}

function partitionPlanOf(
  choice: PartitionChoice,
  plan: ReturnType<typeof planStackShards>,
  partitions: number,
  runners: number
): PartitionPlan {
  const index = choice.kind === 'partition' ? choice.index : null;
  const night = choice.kind === 'partition' ? choice.night : null;
  const partition = index === null ? null : index + 1;
  const shard = shardAt(plan, index);
  return {
    partition,
    partitions,
    night,
    runs: shard.runs,
    expectedSeconds: shard.seconds,
    coverage: coverageOf({ partition, night }, partitions, runners),
  };
}

export function planPartition(env: NodeJS.ProcessEnv): PartitionPlan | null {
  const slot = nightlyShard(env);
  const input: PartitionInput = {
    slot,
    night: env['NIGHTLY_NIGHT'],
    partition: env['BROWSER_PARTITION'],
  };
  if (isWholeSuite(input)) return null;
  const runs = stackRuns(readStackPackages(REPO_ROOT, specPackageDirs()));
  const partitions = partitionCount(runs);
  const choice = choosePartition(input, partitions);
  return partitionPlanOf(
    choice,
    planStackShards(runs, partitions),
    partitions,
    slot.count
  );
}

export function announcePartition(
  plan: PartitionPlan,
  env: NodeJS.ProcessEnv
): void {
  process.stdout.write(
    `[stack] ${plan.coverage} ${String(plan.runs.length)} runs, ~${String(plan.expectedSeconds)} s expected.\n`
  );
  const summary = env['GITHUB_STEP_SUMMARY'];
  if (summary !== undefined && summary !== '')
    appendFileSync(summary, `${plan.coverage}\n`);
}

export async function runStackShard(
  env: NodeJS.ProcessEnv,
  plan: PartitionPlan
): Promise<number> {
  const records = plan.runs.map(pending);
  const record = () => {
    mkdirSync(join(RECORD_PATH, '..'), { recursive: true });
    const { partition, partitions, night, expectedSeconds, coverage } = plan;
    const body = { partition, partitions, night, coverage, expectedSeconds };
    writeFileSync(
      RECORD_PATH,
      `${JSON.stringify({ ...body, runs: records }, null, 2)}\n`
    );
  };
  record();
  let code = 0;
  for (const [position, run] of plan.runs.entries()) {
    process.stdout.write(`\n[spec] ${label(run)}\n`);
    const started = wallClock.now();
    const status = await runSpecProcess(run.dir, env, runArgs(run));
    records[position] = {
      ...pending(run),
      measuredSeconds: Math.round((wallClock.now() - started) / 1000),
      exitCode: status,
    };
    record();
    if (status !== 0 && code === 0) code = status;
  }
  return code;
}
