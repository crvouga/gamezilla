// @io-wall-ok clock environment process
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { TURBO_API, TURBO_TEAM } from '@libs/secrets-shared-ts/turbo-token';
import { killOrphanEsbuildServices } from '@pkgs/dev-owner-server-ts/kill-orphan-esbuild';
import { captureAudit } from './audit-snapshot';
import { ciStageTasks, deploymentTasks } from './ci-stage';
import {
  ciFilters,
  hostFilters,
  isDefaultHost,
  isHost,
  workspaceManifests,
} from './package-hosts';
import { type Change, prChanges } from './pr-selection';
import { SECRETS_RANGE_ENV, secretsScanRange } from './secrets-scan-range';
import { solverSlots } from './solver-slots';
import { MAX_SPEC_PARTS } from './spec-constants';
import { installTaskToolchains } from './task-toolchains';
import { finalExitCode } from './turbo-ci-budget';
import { planOrNull } from './turbo-ci-plan';
import { inGithubActions, runTurbo, startHeartbeat } from './turbo-ci-process';
import { writePlatformCacheKey } from './turbo-platform-key';
import type { RunPlan } from './turbo-preflight';
import { prefetchRemoteHits, restoreEveryHit } from './turbo-preflight';
import {
  RUN_DEADLINE_ENV,
  resolveRunDeadlineSeconds,
  slowCiRunner,
} from './verify-budget';
import { verifyCacheConcurrency } from './verify-cache-concurrency';
import {
  activeProfile,
  applyProfileEnv,
  suiteDeadlineSeconds,
  verifyAggregatorTasks,
} from './verify-profile';

const REPO_ROOT = join(import.meta.dirname, '../../..');
export const RELEASE_JOURNEY_PARTS = 3;
export const RELEASE_JOURNEY_TASKS = Array.from(
  { length: RELEASE_JOURNEY_PARTS },
  (_, part) => `@apps/product-ts#test:release-journeys:${String(part)}`
);
export const STORYBOOK_GENERAL_PARTS = 12;
export const STORYBOOK_JOURNEY_PARTS = 2;
export const STORYBOOK_PARTS =
  STORYBOOK_GENERAL_PARTS + STORYBOOK_JOURNEY_PARTS;
export const STORYBOOK_TASKS = Array.from(
  { length: STORYBOOK_PARTS },
  (_, part) => `@pkgs/ui-root-harness-ts#ci:storybook:${String(part)}`
);
export const MAIN_VERIFY_TASKS = [
  '@libs/tools-harness-ts#verify:root-lint',
  '@libs/tools-harness-ts#ci:syncpack',
  '@libs/tools-harness-ts#ci:audit',
  '@libs/tools-harness-ts#ci:i18n',
  '@libs/tools-harness-ts#ci:agent-commands',
  '@libs/tools-harness-ts#ci:workspace-lifecycle',
  '@libs/infra-server-ts#verify:repository-policy',
  '@libs/tools-harness-ts#ci:cache-hygiene',
  '@libs/tools-harness-ts#ci:package-names',
  '@libs/tools-harness-ts#ci:technology-footprint',
  '@libs/tools-harness-ts#ci:goals',
  '@libs/tools-harness-ts#ci:specs',
  '@libs/tools-harness-ts#ci:conformance',
  '@libs/tools-harness-ts#ci:spec-ownership',
  ...STORYBOOK_TASKS,
  'tc',
  'lint',
  'test',
  'test:contract',
  'test:contract:render',
  ...Array.from({ length: 11 }, (_, index) => `test:contract:${String(index)}`),
  ...Array.from(
    { length: MAX_SPEC_PARTS },
    (_, index) => `test:spec:${String(index)}`
  ),
  'test:unit:1',
  'test:unit:2',
  '@apps/product-ts#verify:worker-retirement',
  ...RELEASE_JOURNEY_TASKS,
  '@apps/product-ts#verify:worker-bundle',
  '@apps/product-ts#verify:rendered-worker',
  '@libs/runtime-server-ts#verify:schema-evolution',
  '@libs/tools-harness-ts#verify:actionlint',
  '@libs/tools-harness-ts#verify:brand-policy',
  '@libs/tools-harness-ts#verify:rebrand',
  '@libs/tools-harness-ts#verify:secrets',
  '@libs/tools-harness-ts#verify:workflow-security',
  'verify:board-contract',
] as const;

const HEALTH_TASK = 'health';

export const REPLAY_BUDGET_ENV = 'QUINT_REPLAY_TRACES';

export type RunMode = 'health' | 'plain';

export function resolveRunMode(rawTaskArgs: readonly string[]): RunMode {
  return rawTaskArgs.includes(HEALTH_TASK) ? 'health' : 'plain';
}

export function runModeFlags(mode: RunMode): readonly string[] {
  return mode === 'health'
    ? ['--only', '--continue=dependencies-successful']
    : [];
}

const TURBO_CACHE_RE = /^(local|remote):(r|rw|w)?(,(local|remote):(r|rw|w)?)?$/;
const TURBO_UI_VALUES = new Set(['tui', 'stream']);
const DEFAULT_CACHE = 'local:rw,remote:rw';
const LOCAL_ONLY_CACHE = 'local:rw';
const CACHE_WORKERS = 16;

function inCi(): boolean {
  return inGithubActions() || process.env['CI'] === 'true';
}

export function hasRemoteCreds(env: NodeJS.ProcessEnv): boolean {
  const token = env['TURBO_TOKEN']?.trim();
  return token !== undefined && token.length > 0;
}

function ensureRemoteCache(cache: string): string {
  if (cache.includes('remote:')) return cache;
  return `${cache},remote:rw`;
}

export function resolveCacheFlag(
  env: NodeJS.ProcessEnv,
  hasRemote: boolean
): string {
  if (!hasRemote) return LOCAL_ONLY_CACHE;
  const fromEnv = env['TURBO_CACHE']?.trim();
  if (
    fromEnv !== undefined &&
    fromEnv.length > 0 &&
    TURBO_CACHE_RE.test(fromEnv)
  ) {
    if (fromEnv.includes(',')) return ensureRemoteCache(fromEnv);
    if (fromEnv.startsWith('remote:')) return `local:rw,${fromEnv}`;
    return ensureRemoteCache(fromEnv);
  }

  return DEFAULT_CACHE;
}

export function defaultVerifyConcurrency(
  cpus: number,
  slots: number = solverSlots(process.env, cpus)
): number {
  return Math.max(1, cpus - slots);
}

function resolveConcurrency(): string {
  const fromEnv = process.env['TURBO_CONCURRENCY']?.trim();
  if (fromEnv !== undefined && fromEnv.length > 0) return fromEnv;
  const cpus = availableParallelism();
  if (process.env['VERIFY_CI_STAGE'] === 'pr') {
    const memorySlots =
      Math.floor(process.availableMemory() / (2 * 1024 ** 3)) - 1;
    return String(Math.max(1, Math.min(cpus, memorySlots)));
  }
  return String(defaultVerifyConcurrency(cpus));
}

export function resolveUi(env: NodeJS.ProcessEnv): string | undefined {
  if (env['TURBO_HASH'] !== undefined) return 'stream';
  const fromEnv = env['TURBO_UI']?.trim();
  if (
    fromEnv !== undefined &&
    fromEnv.length > 0 &&
    TURBO_UI_VALUES.has(fromEnv)
  ) {
    return fromEnv;
  }
  return undefined;
}

export function turboChildEnv(
  source: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    TURBO_TELEMETRY_DISABLED: '1',
    RAYON_NUM_THREADS: '1',
    VERIFY_LINT_THREADS: '1',
    GOMAXPROCS: '1',
    MODEL_VERIFY_CONCURRENCY: '2',
    JAVA_TOOL_OPTIONS: '-XX:ActiveProcessorCount=2',
    JVM_GC_ARGS: '-XX:+UseParallelGC -Xmx4096m -Xms128m',
    ...source,
  };
  if ((env[REPLAY_BUDGET_ENV]?.trim() ?? '') === '')
    delete env[REPLAY_BUDGET_ENV];
  applyProfileEnv(env);
  if (!hasRemoteCreds(env)) return env;
  env['TURBO_TEAM'] = TURBO_TEAM;
  env['TURBO_API'] = TURBO_API;
  return env;
}

const HOST_AGGREGATOR = /^verify:([a-z]+)$/;

const CI_AGGREGATOR = 'verify:ci';

export function ciVerifyArgs(
  manifests = workspaceManifests(REPO_ROOT)
): readonly string[] {
  return [
    ...(process.env['VERIFY_DEPLOYMENT'] === 'true'
      ? deploymentTasks(MAIN_VERIFY_TASKS)
      : ciStageTasks(
          MAIN_VERIFY_TASKS,
          process.env['VERIFY_CI_STAGE'],
          process.env['VERIFY_NIGHTLY_VISUAL_MATRIX'] === 'true'
        )),
    ...ciFilters(manifests),
  ];
}

export function hostVerifyArgs(
  host: Parameters<typeof hostFilters>[1],
  manifests = workspaceManifests(REPO_ROOT)
): readonly string[] {
  return [
    ...MAIN_VERIFY_TASKS.filter(
      (task) => isDefaultHost(host) || !task.includes('#')
    ),
    ...hostFilters(manifests, host),
  ];
}

export function flattenVerifyAggregators(
  taskArgs: readonly string[]
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  function pushLeaf(leaf: string): void {
    if (seen.has(leaf)) return;
    seen.add(leaf);
    out.push(leaf);
  }

  function expand(arg: string): void {
    if (arg === CI_AGGREGATOR) {
      for (const leaf of ciVerifyArgs()) pushLeaf(leaf);
      return;
    }
    const host = HOST_AGGREGATOR.exec(arg)?.[1];
    if (host !== undefined && isHost(host)) {
      for (const leaf of hostVerifyArgs(host)) pushLeaf(leaf);
      return;
    }
    const verifications = verifyAggregatorTasks(
      arg,
      MAIN_VERIFY_TASKS,
      process.env['STORYBOOK_SHARD']
    );
    if (verifications !== null) {
      for (const task of verifications) pushLeaf(task);
      return;
    }
    pushLeaf(arg);
  }

  for (const arg of taskArgs) expand(arg);

  return out;
}

function requireRemoteCredsInCi(hasRemote: boolean): void {
  if (hasRemote || !inCi()) return;
  console.error(
    'turbo-ci-run: TURBO_TOKEN is required for the Vercel Remote Cache. ' +
      'Provide TURBO_TOKEN via GitHub Secrets or local environment so local warms upload and CI reuses them.'
  );
  process.exit(1);
}

function warnLocalCacheOnly(hasRemote: boolean): void {
  if (hasRemote) return;
  console.warn(
    'turbo-ci-run: TURBO_TOKEN missing; using local cache only. ' +
      'Run `turbo login` or export TURBO_TOKEN so local warms upload to the Vercel Remote Cache.'
  );
}

export type PhaseDurations = readonly (readonly [phase: string, ms: number])[];

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatDurations(
  totalMs: number,
  phases: PhaseDurations
): string {
  const parts = phases.map(([phase, ms]) => `${phase} ${formatSeconds(ms)}`);
  return (
    `turbo-ci-run: finished in ${formatSeconds(totalMs)}` +
    (parts.length > 0 ? ` (${parts.join(', ')})` : '')
  );
}

const STARTED = process.hrtime.bigint();
const phases: [phase: string, ms: number][] = [];

function msSince(start: bigint): number {
  return Number((process.hrtime.bigint() - start) / 1_000_000n);
}

async function timed<T>(phase: string, run: () => T | Promise<T>): Promise<T> {
  const start = process.hrtime.bigint();
  try {
    return await run();
  } finally {
    phases.push([phase, msSince(start)]);
  }
}

function exitWithDurations(code: number): never {
  process.stdout.write(`${formatDurations(msSince(STARTED), phases)}\n`);
  process.exit(code);
}

function turboCiFlags(
  cache: string,
  logOrder: string,
  ui: string | undefined
): string[] {
  const TURBO_OUTPUT_LOGS =
    process.env['TURBO_OUTPUT_LOGS']?.trim() || 'errors-only';
  const TURBO_CI_FLAGS = [
    `--concurrency=${resolveConcurrency()}`,
    `--cache-workers=${String(verifyCacheConcurrency(process.env, CACHE_WORKERS))}`,
    `--cache=${cache}`,
    '--framework-inference=false',
    '--summarize',
    `--output-logs=${TURBO_OUTPUT_LOGS}`,
    `--log-order=${logOrder}`,
    ...(ui !== undefined ? [`--ui=${ui}`] : []),
  ] as const;
  return [...TURBO_CI_FLAGS, ...keepGoingFlags()];
}

function keepGoingFlags(): readonly string[] {
  return activeProfile().continueAfterFailure &&
    !process.argv.includes(RESTORE_OUTPUTS_FLAG)
    ? ['--continue=dependencies-successful']
    : [];
}

function cliTaskArgs(): string[] {
  const args = process.argv
    .slice(2)
    .filter((arg) => arg !== RESTORE_OUTPUTS_FLAG && arg !== PLAN_FLAG);
  if (args.length === 0) {
    console.error(
      'usage: bun run libs/tools-harness-ts/scripts/turbo-ci-run.ts <turbo run args…>'
    );
    process.exit(1);
  }
  return args;
}

type RunAnnouncement = {
  readonly cache: string;
  readonly logOrder: string;
  readonly ui: string | undefined;
  readonly deadlineSeconds: number;
  readonly remote: boolean;
  readonly env: NodeJS.ProcessEnv;
};

function announceRun(args: RunAnnouncement): void {
  const { cache, logOrder, ui, deadlineSeconds, remote, env } = args;
  const deadline = Number.isFinite(deadlineSeconds)
    ? `${String(deadlineSeconds)}s`
    : 'none';
  const creds = remote
    ? ` (remote creds present; api=${env['TURBO_API'] ?? TURBO_API}; team=${env['TURBO_TEAM'] ?? TURBO_TEAM})`
    : ' (local cache only)';
  process.stdout.write(
    `turbo-ci-run: cache=${cache} concurrency=${resolveConcurrency()} log-order=${logOrder} deadline=${deadline}` +
      (ui !== undefined ? ` ui=${ui}` : '') +
      creds +
      '\n'
  );
}

async function warmInputs(
  plan: RunPlan | null,
  env: NodeJS.ProcessEnv
): Promise<void> {
  if (plan === null) return;
  if (plan.remoteHits.length > 0)
    await timed('prefetch', () => prefetchRemoteHits(plan, REPO_ROOT, env));
  await timed('toolchains', () =>
    installTaskToolchains(
      plan.toExecute.map((task) => task.taskId),
      REPO_ROOT
    )
  );
}

async function main(): Promise<void> {
  const env = turboChildEnv();
  writePlatformCacheKey();
  const remote = hasRemoteCreds(env);
  requireRemoteCredsInCi(remote);
  warnLocalCacheOnly(remote);
  const cache = resolveCacheFlag(env, remote);
  const logOrder =
    process.env['TURBO_LOG_ORDER']?.trim() || (inCi() ? 'grouped' : 'auto');
  const ui = resolveUi(process.env);

  const restore = process.argv.includes(RESTORE_OUTPUTS_FLAG);
  const rawTaskArgs = cliTaskArgs();

  const mode = resolveRunMode(rawTaskArgs);
  const taskArgs = prepareTaskArgs(rawTaskArgs);
  env[SECRETS_RANGE_ENV] = secretsScanRange(env);
  const changes = pullRequestChanges(rawTaskArgs, env);

  const ci = inCi();
  const slowRunner = slowCiRunner(ci, availableParallelism());
  const deadlineSeconds = deadlineFor(rawTaskArgs, mode, slowRunner, ci);
  announceRun({ cache, logOrder, ui, deadlineSeconds, remote, env });

  const fullRunArgs = [
    'run',
    ...taskArgs,
    ...rootExcludeFiltersFor(taskArgs),
    ...runModeFlags(mode),
  ];
  const planned = await timed('plan', () =>
    planOrNull({
      runArgs: fullRunArgs,
      cache,
      env,
      changes,
      root: REPO_ROOT,
      concurrency: Number(resolveConcurrency()),
    })
  );
  if (process.argv.includes(PLAN_FLAG)) exitWithDurations(0);
  const plan = restore && planned ? restoreEveryHit(planned) : planned;
  if (plan !== null && plan.toExecute.length === 0 && !restore) {
    exitWithDurations(
      finalExitCode({ status: 0, slowRunner, ran: false, root: REPO_ROOT })
    );
  }
  await warmInputs(plan, env);
  const runArgs = turboRunArgs(fullRunArgs, plan, restore);
  const flags = turboCiFlags(cache, logOrder, ui);

  const stopHeartbeat = startHeartbeat();
  const status = await timed('turbo', () =>
    runTurbo([...runArgs, ...flags], env, {
      deadlineSeconds,
      root: REPO_ROOT,
    })
  );
  stopHeartbeat();

  killOrphanEsbuildServices({ commandIncludes: REPO_ROOT });
  exitWithDurations(
    finalExitCode({ status, slowRunner, ran: true, root: REPO_ROOT })
  );
}

function runDeadlineSeconds(
  mode: RunMode,
  slowRunner: boolean,
  ci: boolean
): number {
  return resolveRunDeadlineSeconds(process.env, {
    isHealth: mode === 'health',
    slowRunner,
    warmRunner: ci && !slowRunner,
  });
}

function deadlineFor(
  rawTaskArgs: readonly string[],
  mode: RunMode,
  slowRunner: boolean,
  ci: boolean
): number {
  const runDeadline = runDeadlineSeconds(mode, slowRunner, ci);
  if (!Number.isFinite(runDeadline)) return runDeadline;
  const override = Number.parseInt(
    process.env[RUN_DEADLINE_ENV]?.trim() ?? '',
    10
  );
  const suite =
    Number.isInteger(override) && override > 0
      ? null
      : suiteDeadlineSeconds(rawTaskArgs);
  return suite ?? runDeadline;
}

function prepareTaskArgs(raw: readonly string[]): string[] {
  const args = flattenVerifyAggregators(raw);
  if (args.includes('@libs/tools-harness-ts#ci:audit')) captureAudit(REPO_ROOT);
  return args;
}

function turboRunArgs(
  fullRunArgs: readonly string[],
  plan: RunPlan | null,
  restoreOutputs: boolean
): string[] {
  if (restoreOutputs) return [...fullRunArgs, '--continue'];
  if (plan === null) return [...fullRunArgs];
  return ['run', ...plan.toExecute.map((task) => task.taskId)];
}

const RESTORE_OUTPUTS_FLAG = '--restore-outputs';
const PLAN_FLAG = '--plan';

function pullRequestChanges(
  rawTaskArgs: readonly string[],
  env: NodeJS.ProcessEnv
): readonly Change[] | undefined {
  if (
    process.env['VERIFY_CI_STAGE'] !== 'pr' ||
    !rawTaskArgs.includes(CI_AGGREGATOR)
  )
    return undefined;
  return prChanges(env[SECRETS_RANGE_ENV] ?? '', REPO_ROOT);
}

export function rootExcludeFiltersFor(taskArgs: readonly string[]): string[] {
  const hasExplicitFilter = taskArgs.some((a) => a.startsWith('--filter='));
  const hasPackageTasks = taskArgs.some(
    (a) => !a.startsWith('//') && !a.startsWith('--') && !a.includes('#')
  );
  if (hasExplicitFilter || !hasPackageTasks) return [];
  const filters = [...ciFilters(workspaceManifests(REPO_ROOT))];
  if (taskArgs.some((a) => a.startsWith('//'))) filters.push('--filter=//');
  return filters;
}

if (import.meta.main) {
  await main();
}
