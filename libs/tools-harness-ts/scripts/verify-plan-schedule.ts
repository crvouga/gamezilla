// @io-wall-ok filesystem environment
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { packShardEvidence } from './verify-evidence-pack';
import type { Result } from './verify-shard-results';
import type { VerifyPlan, VerifyShard } from './verify-shards';
import { executes, validatePlan } from './verify-shards';

export type VerifySchedule = {
  readonly shards: readonly number[];
  readonly consumers: boolean;
  readonly cached: readonly number[];
};

export function startedFirst(plan: VerifyPlan): VerifyPlan {
  const verifications = plan.shards.filter(
    (shard) => shard.stage === 'verifications'
  );
  const started: VerifyPlan = {
    ...plan,
    shards: [
      ...verifications.filter(executes),
      ...verifications.filter((shard) => !executes(shard)),
      ...plan.shards.filter((shard) => shard.stage !== 'verifications'),
    ].map((shard, index) => ({ ...shard, index })),
  };
  validatePlan(started);
  return started;
}

export function shardMatrix(
  schedule: Pick<VerifySchedule, 'shards'>,
  runId = 0
): string {
  if (schedule.shards.some((shard, place) => shard !== place))
    throw new Error('Shards with work must be numbered first');
  const sharedSlots = 6;
  return JSON.stringify(
    schedule.shards.map((shard) => ({
      '-': '-'.repeat(1 + ((runId + shard) % sharedSlots)),
      '+': '+'.repeat(shard + 1),
    }))
  );
}

export function deploymentPlan(plan: VerifyPlan): VerifyPlan {
  if (verifySchedule(plan).shards.length > 1) return plan;
  const seconds = plan.shards.reduce((sum, shard) => sum + shard.seconds, 0);
  const single: VerifyPlan = {
    ...plan,
    shards: [{ index: 0, stage: 'verifications', tasks: plan.tasks, seconds }],
  };
  validatePlan(single);
  return single;
}

export function verifySchedule(plan: VerifyPlan): VerifySchedule {
  return {
    shards: plan.shards
      .filter((shard) => shard.stage === 'verifications' && executes(shard))
      .map((shard) => shard.index),
    consumers: plan.shards.some(
      (shard) => shard.stage === 'consumers' && executes(shard)
    ),
    cached: plan.shards
      .filter((shard) => shard.stage !== 'prerequisites' && !executes(shard))
      .map((shard) => shard.index),
  };
}

export function cachedShardResult(shard: VerifyShard) {
  if (executes(shard))
    throw new Error(`Shard ${shard.index} has uncached tasks`);
  const tasks: Result[] = shard.tasks.map((task) => ({
    taskId: task.taskId,
    hash: task.hash,
    passed: true,
    cache: 'HIT',
    milliseconds: 0,
    exitCode: 0,
  }));
  return {
    index: shard.index,
    taskCount: tasks.length,
    estimatedSeconds: shard.seconds,
    actualMs: 0,
    prefetchMs: 0,
    executionMs: 0,
    verdict: 0,
    hits: tasks.length,
    tasks,
  };
}

const ROOT = join(import.meta.dirname, '../../..');
const DIRECTORY = '.cache/verify-ci';
const CACHED = `${DIRECTORY}/cached`;

export function writeSchedule(
  plan: VerifyPlan,
  root = ROOT,
  output = process.env['GITHUB_OUTPUT']
): VerifySchedule {
  const schedule = verifySchedule(plan);
  removeTree(join(root, CACHED));
  mkdirSync(join(root, CACHED), { recursive: true });
  mkdirSync(join(root, DIRECTORY, 'results'), { recursive: true });
  for (const index of schedule.cached) {
    const path = `${DIRECTORY}/results/shard-${index}.json`;
    writeFileSync(
      join(root, path),
      JSON.stringify(
        cachedShardResult(present(plan.shards[index], 'plan.shards[index]'))
      )
    );
    packShardEvidence(root, index, [path], CACHED);
  }
  if (output) {
    const matrix = shardMatrix(
      schedule,
      Number(process.env['GITHUB_RUN_ID'] ?? 0)
    );
    if (plan.shards.length === 1) appendFileSync(output, 'single_runner=+\n');
    appendFileSync(
      output,
      `shards=${matrix}\nconsumers=${schedule.consumers ? '+' : '-'}\n`
    );
  }
  return schedule;
}
