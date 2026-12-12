// @io-wall-ok clock filesystem process
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { captureAudit } from './audit-snapshot';
import {
  GAME_SPEC_NIGHTS,
  gameSpecPlanArgs,
  nightlyGameSpecTurn,
} from './nightly-game-spec-turn';
import { SECRETS_RANGE_ENV, secretsScanRange } from './secrets-scan-range';
import { flattenVerifyAggregators, turboChildEnv } from './turbo-ci-run';
import { captureTurboDryRun } from './turbo-dry-run';
import type { GlobalCacheInputs } from './turbo-dry-run-projection';
import { writePlatformCacheKey } from './turbo-platform-key';
import type { RunPlan } from './turbo-preflight';
import {
  planFromDryRun,
  planFromTasks,
  resolveRemoteHits,
  wallArtifactQuery,
} from './turbo-preflight';
import { BATCH_ID } from './unit-batch';
import { resolveRunDeadlineSeconds } from './verify-budget';
import { cacheDiagnostics } from './verify-cache-diagnostics';
import {
  deploymentPlan,
  startedFirst,
  writeSchedule,
} from './verify-plan-schedule';
import { profileManifest } from './verify-profile';
import type { ShardSizing, VerifyPlan, VerifyTask } from './verify-shards';
import {
  adaptiveShardTarget,
  balanceShards,
  planWarnings,
} from './verify-shards';
import { readScheduleCosts } from './verify-task-costs';
import { estimateScheduledTask, shardSummary } from './verify-task-estimates';
import { groupedVerifyTasks } from './verify-unit-batches';

const ROOT = join(import.meta.dirname, '../../..');
const DIRECTORY = join(ROOT, '.cache/verify-ci');
const SHARD_SETUP_SECONDS = 30;

const SHARD_SETUP_MULTIPLE = 3;

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function positive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function shardSizing(env: NodeJS.ProcessEnv): ShardSizing {
  const slots = Number(env['VERIFY_CONCURRENCY'] ?? '1');
  return {
    setupSeconds: positive(
      env['VERIFY_SHARD_SETUP_SECONDS'],
      SHARD_SETUP_SECONDS
    ),
    setupMultiple: SHARD_SETUP_MULTIPLE,
    slots: Number.isSafeInteger(slots) && slots > 0 ? slots : 1,
  };
}

const DEADLINE_FILL = 0.6;

function shardFillSeconds(env: NodeJS.ProcessEnv): number {
  const deadline = resolveRunDeadlineSeconds(env, {
    slowRunner: true,
  });
  return deadline * DEADLINE_FILL * shardSizing(env).slots;
}

export function planShards(
  tasks: readonly VerifyTask[],
  env: NodeJS.ProcessEnv
): VerifyPlan {
  const fillSeconds =
    env['GITHUB_WORKFLOW'] === 'Release' ? Infinity : shardFillSeconds(env);
  const target = adaptiveShardTarget(tasks, shardSizing(env), fillSeconds);
  const matrixCapacity = Number(
    env['VERIFY_MAX_PARALLEL'] ?? env['VERIFY_SHARDS'] ?? '16'
  );
  const activeRuns = Math.max(1, Number(env['VERIFY_ACTIVE_RUNS'] || 1));
  const runners = Math.max(1, Math.floor(matrixCapacity / activeRuns));
  const plan = startedFirst(
    balanceShards(
      tasks,
      Number(env['VERIFY_SHARDS'] ?? '16'),
      target.targetSeconds,
      { runners, fillSeconds }
    )
  );
  const shardCount = plan.shards.filter(
    (shard) => shard.stage === 'verifications' && shard.tasks.length > 0
  ).length;
  printLine(
    `shards: ${String(shardCount)} for ${target.uncachedSeconds.toFixed(0)} s of uncached work; ` +
      `${target.targetSeconds.toFixed(0)} s per shard (efficiency floor ${target.efficiencySeconds.toFixed(0)} s, ` +
      `longest group ${target.longestGroupSeconds.toFixed(0)} s); ` +
      `cap ${env['VERIFY_SHARDS'] ?? '16'}, ${runners} runner share of ${matrixCapacity} across ${activeRuns} active runs`
  );
  return env['VERIFY_DEPLOYMENT'] === 'true' ? deploymentPlan(plan) : plan;
}

type DryRun = ReturnType<typeof captureTurboDryRun>;

type PlanningContext = {
  readonly started: bigint;
  readonly auditMs: number;
  readonly discoveryMs: number;
  readonly lookupMs: number;
  readonly tasks: readonly VerifyTask[];
  readonly remoteResponses: Record<number, number>;
  readonly repoWide: ReturnType<typeof repoWideInputs>;
  readonly responsesByHash: Record<string, number>;
};

function prepareEnv(): NodeJS.ProcessEnv {
  const env = turboChildEnv();
  if (env['CI'] === 'true' && !env['TURBO_TOKEN'])
    throw new Error('CI requires TURBO_TOKEN');
  env[SECRETS_RANGE_ENV] = secretsScanRange(env);
  writePlatformCacheKey(ROOT, 'verify-plan');
  return env;
}

function dryRunTasks(env: NodeJS.ProcessEnv): DryRun {
  return captureTurboDryRun(
    [
      'run',
      ...gameSpecPlanArgs(
        flattenVerifyAggregators(['verify:ci']),
        ROOT,
        env['VERIFY_GAME_SPEC_TURN_CREATED_AT']
      ),
      '--framework-inference=false',
      '--cache=local:rw',
    ],
    ROOT,
    env
  );
}

function turnSelectedTasks(
  raw: DryRun,
  env: NodeJS.ProcessEnv
): DryRun['tasks'] {
  const createdAt = env['VERIFY_GAME_SPEC_TURN_CREATED_AT'];
  const turn = createdAt ? nightlyGameSpecTurn(createdAt) : undefined;
  if (!turn) return raw.tasks;
  const selected = raw.tasks.filter((task) => turn.includes(task.taskId));
  printLine(
    `Game specs: UTC turn ${turn.turn + 1}/${GAME_SPEC_NIGHTS}; selected ${selected.filter((task) => task.taskId.startsWith('@libs/games-harness-ts#test:spec:')).length} numbered game partitions. Dispatch group=gate for every partition.`
  );
  return selected;
}

function scheduledTasks(
  raw: DryRun,
  resolved: RunPlan,
  costs: ReturnType<typeof readScheduleCosts>
): VerifyTask[] {
  const definitions = new Map(raw.tasks.map((task) => [task.taskId, task]));
  return resolved.tasks.map((task) => {
    const definition = present(
      definitions.get(task.taskId),
      `task definition ${task.taskId}`
    );
    return {
      ...task,
      command: definition.command,
      directory: present(definition.directory, `task directory ${task.taskId}`),
      ...estimateScheduledTask(task.taskId, costs),
    };
  });
}

function writePlanningRecords(
  plan: VerifyPlan,
  context: PlanningContext
): void {
  mkdirSync(DIRECTORY, { recursive: true });
  writeFileSync(join(DIRECTORY, 'plan.json'), JSON.stringify(plan));
  writeFileSync(
    join(DIRECTORY, 'planning.json'),
    JSON.stringify({
      discoveryMs: context.discoveryMs,
      auditMs: context.auditMs,
      lookupMs: context.lookupMs,
      totalMs: Number(process.hrtime.bigint() - context.started) / 1e6,
      tasks: context.tasks.length,
      hits: context.tasks.filter((task) => task.hit).length,
      remoteResponses: context.remoteResponses,
      repoWide: context.repoWide,
      cacheMisses: cacheDiagnostics(context.tasks, context.responsesByHash),
    })
  );
}

function printCacheMisses(
  tasks: readonly VerifyTask[],
  responsesByHash: Record<string, number>
): void {
  for (const miss of cacheDiagnostics(tasks, responsesByHash).slice(0, 5))
    printLine(`cache miss ${miss.taskId} ${miss.hash}: ${miss.reason}`);
}

export async function createVerifyPlan(): Promise<void> {
  const started = process.hrtime.bigint();
  const auditMs = captureAudit(ROOT);
  const discoveryStarted = process.hrtime.bigint();
  const env = prepareEnv();
  const raw = dryRunTasks(env);
  const discoveryMs = Number(process.hrtime.bigint() - discoveryStarted) / 1e6;
  const lookupStarted = process.hrtime.bigint();
  const local = planFromDryRun({ ...raw, tasks: turnSelectedTasks(raw, env) });
  const costs = readScheduleCosts();
  const { resolved, remoteResponses, responsesByHash } = await resolveCache(
    local,
    env
  );
  const repoWide = repoWideInputs(raw.globalCacheInputs);
  const selected = scheduledTasks(raw, resolved, costs);
  if (env['VERIFY_CACHE_MODE'] === 'cold')
    for (const task of selected)
      Object.assign(task, { hit: false, source: null });
  const { tasks, slots } = groupedVerifyTasks(selected, env);
  if (slots.length)
    await resolveBatches(tasks, env, remoteResponses, responsesByHash);
  const lookupMs = Number(process.hrtime.bigint() - lookupStarted) / 1e6;
  const plan = planShards(tasks, env);
  writePlanningRecords(plan, {
    started,
    auditMs,
    discoveryMs,
    lookupMs,
    tasks,
    remoteResponses,
    repoWide,
    responsesByHash,
  });
  printPlan(plan, discoveryMs, lookupMs);
  printLine(`repo-wide hash inputs: ${JSON.stringify(repoWide)}`);
  schedulePlan(plan);
  printCacheMisses(tasks, responsesByHash);
  writeContext(env, slots);
}

function writeContext(
  env: NodeJS.ProcessEnv,
  unitBatches: readonly string[]
): void {
  const manifest = profileManifest(env);
  writeFileSync(join(DIRECTORY, 'profile.json'), JSON.stringify(manifest));
  printLine(`profile: ${JSON.stringify(manifest)}`);
  writeFileSync(
    join(DIRECTORY, 'context.json'),
    JSON.stringify({
      unitBatches,
      secretsRange: env[SECRETS_RANGE_ENV],
      platformKey: readFileSync(join(ROOT, 'turbo-platform-key.json'), 'utf8'),
    })
  );
}

if (import.meta.main) await createVerifyPlan();

async function resolveBatches(
  tasks: VerifyTask[],
  env: NodeJS.ProcessEnv,
  remoteResponses: Record<number, number>,
  responsesByHash: Record<string, number>
) {
  const batches = tasks.filter((task) => task.taskId.startsWith(BATCH_ID));
  const { resolved } = await resolveCache(
    planFromTasks(batches),
    env,
    remoteResponses,
    responsesByHash
  );
  const byId = new Map(resolved.tasks.map((task) => [task.taskId, task]));
  for (const task of batches)
    Object.assign(task, present(byId.get(task.taskId), 'batch cache status'));
}

async function resolveCache(
  local: RunPlan,
  env: NodeJS.ProcessEnv,
  remoteResponses: Record<number, number> = {},
  responsesByHash: Record<string, number> = {}
) {
  const query = wallArtifactQuery(env, (status, hash) => {
    responsesByHash[hash] = status;
    remoteResponses[status] = (remoteResponses[status] ?? 0) + 1;
  });
  const resolved =
    env['TURBO_TOKEN'] && env['VERIFY_CACHE_MODE'] !== 'cold'
      ? await resolveRemoteHits(local, query)
      : local;
  if (remoteResponses[401] || remoteResponses[403])
    throw new Error(
      'Remote cache authentication rejected; verification TURBO_TOKEN and scope'
    );
  if (env['TURBO_TOKEN'])
    printLine(
      `cache: ${new URL(present(env['TURBO_API'], "env['TURBO_API']")).origin}; scope ${env['TURBO_TEAM']}; artifact statuses ${JSON.stringify(remoteResponses)}`
    );
  return { resolved, remoteResponses, responsesByHash };
}

export function repoWideInputs(global: GlobalCacheInputs | undefined) {
  return {
    files: Object.fromEntries(
      Object.entries(global?.files ?? {})
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([path, hash]) => [path, hash.slice(0, 12)])
    ),
    rootExternalDependencies: global?.hashOfExternalDependencies ?? '',
    rootWorkspaceDependencies: global?.hashOfInternalDependencies ?? '',
  };
}

function schedulePlan(plan: ReturnType<typeof balanceShards>): void {
  const schedule = writeSchedule(plan);
  printLine(
    `schedule: ${schedule.shards.length} of ${plan.shards.filter((shard) => shard.stage === 'verifications').length} shards have uncached work; consumers ${schedule.consumers ? 'scheduled' : 'cached'}; ${schedule.cached.length} shards recorded from the cache`
  );
}

function printPlan(
  plan: ReturnType<typeof balanceShards>,
  discoveryMs: number,
  lookupMs: number
): void {
  for (const shard of plan.shards)
    if (shard.tasks.length > 0 || shard.stage !== 'verifications')
      printLine(shardSummary(shard));
  for (const warning of planWarnings(plan))
    console.warn(`::warning::${warning}`);
  printLine(
    `plan: ${plan.tasks.length} exact task identities; discovery ${discoveryMs.toFixed(0)}ms; cache lookup ${lookupMs.toFixed(0)}ms`
  );
}
