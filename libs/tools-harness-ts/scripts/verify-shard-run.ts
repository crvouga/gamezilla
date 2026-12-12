// @io-wall-ok clock filesystem process platform

import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { writeHostKey } from './package-hosts';
import { SECRETS_RANGE_ENV } from './secrets-scan-range';
import { turboChildEnv } from './turbo-ci-run';
import { writePlatformCacheKey } from './turbo-platform-key';
import { configureBatches } from './unit-batch';
import { readLatestRunSummary, SLOW_RUNNER_MULTIPLIER } from './verify-budget';
import { packShardEvidence } from './verify-evidence-pack';
import { preserveInterruptedModels } from './verify-interrupted-models';
import { copyModelEvidence } from './verify-model-evidence';
import {
  readPlanContext,
  readPlatformKey,
  readVerifyPlan,
} from './verify-plan-shape';
import { packPlan } from './verify-plan-transfer';
import { activeProfile } from './verify-profile';
import type { Diagnosis } from './verify-shard-diagnosis';
import { diagnoseShard } from './verify-shard-diagnosis';
import type { ShardExecution } from './verify-shard-process';
import { executeShard } from './verify-shard-process';
import type { Result } from './verify-shard-results';
import { collectResults } from './verify-shard-results';
import { redactSecrets } from './verify-shard-stream';
import type { VerifyPlan } from './verify-shards';
import { validatePlan } from './verify-shards';
import { prepareStage, stageCachePaths } from './verify-stage-cache';

const ROOT = join(import.meta.dirname, '../../..');
const DIRECTORY = join(ROOT, '.cache/verify-ci');
const VERIFY_TIME_SCALE_ENV = 'QUINT_VERIFY_TIME_SCALE';

const NOTHING_TO_EXECUTE: ShardExecution = {
  status: 0,
  stop: null,
  stream: { running: [], finished: [], failed: [], overBudget: [] },
};

const describeTask = (task: { taskId: string; hash: string }): string =>
  `${task.taskId} (${task.hash})`;

function readPlan(): VerifyPlan {
  const plan = readVerifyPlan(
    readFileSync(join(DIRECTORY, 'plan.json'), 'utf8')
  );
  validatePlan(plan);
  return plan;
}

type Shard = VerifyPlan['shards'][number];

type Staged = {
  readonly missing: Awaited<ReturnType<typeof prepareStage>>['missing'];
  readonly dependencies: Awaited<
    ReturnType<typeof prepareStage>
  >['dependencies'];
  readonly needed: ReadonlySet<string>;
  readonly execute: readonly string[];
  readonly blockedCount: number;
  readonly prefetchMs: number;
};

async function stageShard(
  plan: VerifyPlan,
  shard: Shard,
  env: NodeJS.ProcessEnv
): Promise<Staged> {
  const prefetchStart = process.hrtime.bigint();
  const { roots, dependencies, missing, blocked } = await prepareStage(
    plan,
    shard,
    env,
    ROOT
  );
  for (const task of missing)
    console.error(
      `Missing prerequisite artifact: ${describeTask(task)}; dependent tasks fail without duplicate execution`
    );
  return {
    missing,
    dependencies,
    needed: new Set(dependencies.map((task) => task.taskId)),
    execute: roots
      .filter((task) => !blocked.has(task.taskId))
      .map((task) => task.taskId),
    blockedCount: blocked.size,
    prefetchMs: Number(process.hrtime.bigint() - prefetchStart) / 1e6,
  };
}

async function runStaged(
  staged: Staged,
  shard: Shard,
  env: NodeJS.ProcessEnv
): Promise<{ execution: ShardExecution; executionMs: number }> {
  const executionStart = process.hrtime.bigint();
  const execution = staged.execute.length
    ? await executeShard(staged.execute, env, [
        ...shard.tasks,
        ...staged.dependencies,
      ])
    : NOTHING_TO_EXECUTE;
  const executionMs = Number(process.hrtime.bigint() - executionStart) / 1e6;
  return { execution, executionMs };
}

function diagnose(args: {
  index: number;
  shard: Shard;
  execution: ShardExecution;
  results: readonly Result[];
  missing: Staged['missing'];
  budgetOverruns: Parameters<typeof diagnoseShard>[0]['budgetOverruns'];
  actualMs: number;
}): Diagnosis | null {
  const { index, shard, execution, results, missing, budgetOverruns } = args;
  return diagnoseShard({
    index,
    stop: execution.stop,
    planned: shard.tasks,
    estimatedSeconds: shard.seconds,
    actualSeconds: args.actualMs / 1000,
    stream: execution.stream,
    summaryFailures: failedVerdicts(results),
    missingPrerequisites: missing.map(describeTask),
    budgetOverruns,
  });
}

function logShardSummary(args: {
  index: number;
  shard: Shard;
  actualMs: number;
  prefetchMs: number;
  hits: number;
  plannedMisses: number;
}): void {
  const { index, shard, actualMs, prefetchMs, hits, plannedMisses } = args;
  process.stdout.write(
    `shard ${index}: ${shard.tasks.length} tasks; estimated ${shard.seconds.toFixed(1)} task-seconds; actual ${(actualMs / 1000).toFixed(3)}s; ${hits} hits; ${plannedMisses} planned misses; prefetch ${prefetchMs.toFixed(0)}ms\n`
  );
}

export async function runShard(
  index: number,
  transfer = true
): Promise<number> {
  const start = process.hrtime.bigint();
  const plan = readPlan();
  const shard = plan.shards[index];
  if (!shard) throw new Error(`Unknown shard ${index}`);
  const env = turboChildEnv();
  applyPlanContext(env, ROOT);
  env[VERIFY_TIME_SCALE_ENV] ??= String(SLOW_RUNNER_MULTIPLIER);
  const plannedMisses = shard.tasks.filter((task) => !task.hit).length;
  const staged = await stageShard(plan, shard, env);
  const { execution, executionMs } = await runStaged(staged, shard, env);
  const summary = staged.execute.length ? readLatestRunSummary(ROOT) : null;
  const { results, verdict, budgetOverruns } = collectResults({
    plan,
    shard,
    summary,
    needed: staged.needed,
    status: execution.status || (staged.blockedCount > 0 ? 1 : 0),
    env,
    running: execution.stream.running,
    onComplete: (line) => process.stdout.write(`${line}\n`),
  });
  const actualMs = Number(process.hrtime.bigint() - start) / 1e6;
  const diagnosis =
    verdict === 0
      ? null
      : diagnose({
          index,
          shard,
          execution,
          results,
          missing: staged.missing,
          budgetOverruns,
          actualMs,
        });
  const hits = writeResult({
    index,
    shard,
    results,
    verdict,
    diagnosis,
    timings: { actualMs, prefetchMs: staged.prefetchMs, executionMs },
  });
  if (transfer) transferEvidence(index, results, env, verdict !== 0);
  logShardSummary({
    index,
    shard,
    actualMs,
    prefetchMs: staged.prefetchMs,
    hits,
    plannedMisses,
  });
  if (diagnosis) announceFailure(index, diagnosis, env);
  return verdict;
}

function writeResult(args: {
  index: number;
  shard: VerifyPlan['shards'][number];
  results: readonly Result[];
  verdict: number;
  diagnosis: Diagnosis | null;
  timings: { actualMs: number; prefetchMs: number; executionMs: number };
}): number {
  const { index, shard, results, verdict, diagnosis, timings } = args;
  const hits = results.filter((task) => task.cache === 'HIT').length;
  mkdirSync(join(DIRECTORY, 'results'), { recursive: true });
  writeFileSync(
    join(DIRECTORY, 'results', `shard-${index}.json`),
    JSON.stringify({
      index,
      taskCount: shard.tasks.length,
      estimatedSeconds: shard.seconds,
      ...timings,
      verdict,
      ...(diagnosis
        ? { failure: { kind: diagnosis.kind, headline: diagnosis.headline } }
        : {}),
      hits,
      tasks: results,
    })
  );
  return hits;
}

function failedVerdicts(
  results: readonly Result[]
): { taskId: string; exitCode: number }[] {
  return results
    .filter((task) => !task.passed && !task.interrupted)
    .map((task) => ({ taskId: task.taskId, exitCode: task.exitCode }));
}

function announceFailure(
  index: number,
  diagnosis: Diagnosis,
  env: NodeJS.ProcessEnv
): void {
  console.error(redactSecrets(diagnosis.text, env));
  console.error(
    `::error title=Verify shard ${index} — ${diagnosis.kind}::${redactSecrets(diagnosis.headline, env).replaceAll('\n', ' ')}`
  );
  const summary = env['GITHUB_STEP_SUMMARY'];
  if (summary)
    appendFileSync(summary, `${redactSecrets(diagnosis.markdown, env)}\n`);
}

function transferEvidence(
  index: number,
  results: readonly Result[],
  env: NodeJS.ProcessEnv,
  failed: boolean
): void {
  try {
    if (activeProfile(env).reports) {
      preserveFailedReports(results);
    }
    packEvidence(index, failed);
  } catch (error) {
    console.error(
      redactSecrets(`Evidence transfer unavailable: ${String(error)}`, env)
    );
    throw error;
  }
}

function packEvidence(index: number, failed: boolean): void {
  const paths = [`.cache/verify-ci/results/shard-${index}.json`];
  const plan = readPlan();
  paths.push(
    ...stageCachePaths(
      plan,
      present(plan.shards[index], 'plan.shards[index]'),
      ROOT,
      failed
    )
  );
  if (
    present(plan.shards[index], 'plan.shards[index]').stage === 'prerequisites'
  ) {
    writeFileSync(join(DIRECTORY, 'plan.payload'), packPlan());
    paths.push('.cache/verify-ci/plan.payload');
  }
  if (existsSync(join(DIRECTORY, 'failed-reports')))
    paths.push('.cache/verify-ci/failed-reports');
  packShardEvidence(ROOT, index, paths);
}

function preserveFailedReports(results: readonly Result[]): void {
  for (const result of results.filter((task) => !task.passed)) {
    if (
      /#verify:models(?::\d+){0,2}$/.test(result.taskId) ||
      result.taskId === '@apps/product-ts#test:contract' ||
      /@apps\/product-ts#test:contract:\d+$/.test(result.taskId)
    ) {
      const task = result.taskId.slice(0, result.taskId.indexOf('#'));
      const modelPath = join(
        task.replace('@', ''),
        '.cache/harness-report/models'
      );
      copyModelEvidence(
        join(ROOT, modelPath),
        join(DIRECTORY, 'failed-reports', modelPath)
      );
      preserveInterruptedModels(
        join(ROOT, task.replace('@', '')),
        join(DIRECTORY, 'failed-reports', modelPath)
      );
    }
    const relative = specBucket(result.taskId);
    if (relative === null) continue;
    if (existsSync(join(ROOT, relative)))
      cpSync(
        join(ROOT, relative),
        join(DIRECTORY, 'failed-reports', relative),
        { recursive: true }
      );
  }
}

function specBucket(taskId: string): string | null {
  const match = /^@(apps|libs|pkgs)\/([a-z0-9-]+)#test:spec:(\d+)$/.exec(
    taskId
  );
  if (match === null) return null;
  return join(
    `${match[1]}/${match[2]}`,
    '.cache/harness-report',
    `part-${match[3]}`
  );
}

if (import.meta.main) process.exit(await runShard(Number(process.argv[2])));

export function applyPlanContext(env: NodeJS.ProcessEnv, root: string): void {
  const context = readPlanContext(
    readFileSync(join(root, '.cache/verify-ci/context.json'), 'utf8')
  );
  configureBatches(context.unitBatches ?? [], env);
  env[SECRETS_RANGE_ENV] = context.secretsRange;
  const platform = readPlatformKey(context.platformKey);
  if (
    platform.platform !== process.platform ||
    platform.arch !== process.arch ||
    platform.bun !== Bun.version
  )
    throw new Error(
      'Platform or Bun version differs from immutable Verify plan'
    );
  if (env['BUN_CHROME_PATH']) {
    writePlatformCacheKey();
    if (
      readFileSync(join(root, 'turbo-platform-key.json'), 'utf8') !==
      context.platformKey
    )
      throw new Error(
        'Renderer/platform differs from plan; install the pinned Chrome and Bun versions'
      );
  }
  writeHostKey(root);
  writeFileSync(join(root, 'turbo-platform-key.json'), context.platformKey);
}
