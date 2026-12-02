// @io-wall-ok clock timers filesystem process environment platform
import { type ChildProcess, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { writeSpecInputs } from '@libs/harness-ts/spec-inputs';
import { TURBO_API, TURBO_TEAM } from '@libs/secrets-shared-ts/turbo-token';
import { killOrphanEsbuildServices } from '@pkgs/dev-owner-server-ts/kill-orphan-esbuild';
import { capture } from '@pkgs/os-server-ts/command';
import { captureAudit } from './audit-snapshot';
import { ciStageTasks, deploymentTasks } from './ci-stage';
import { killProcessTree } from './kill-process-tree';
import {
  ciFilters,
  hostFilters,
  isDefaultHost,
  isHost,
  workspaceManifests,
  writeHostKey,
} from './package-hosts';
import {
  admitPrMisses,
  type Change,
  describePrSelection,
  packageDirectories,
  prChanges,
  selectPrTasks,
} from './pr-selection';
import { describeRunningTasks } from './running-tasks';
import { SECRETS_RANGE_ENV, secretsScanRange } from './secrets-scan-range';
import { solverSlots } from './solver-slots';
import { MAX_SPEC_PARTS } from './spec-packages';
import { installTaskToolchains } from './task-toolchains';
import { captureTurboDryRun } from './turbo-dry-run';
import type { RunPlan } from './turbo-preflight';
import {
  dryRunPlan,
  localCacheFlag,
  planFromDryRun,
  planFromTasks,
  prefetchRemoteHits,
  readsRemoteCache,
  resolveRemoteHits,
  restoreEveryHit,
  wallArtifactQuery,
} from './turbo-preflight';
import {
  DEADLINE_FLUSH_MS,
  findBudgetOverruns,
  formatBudgetOverruns,
  gateExitCode,
  RUN_DEADLINE_ENV,
  readLatestRunSummary,
  resolveRunDeadlineSeconds,
  slowCiRunner,
  slowestExecuted,
} from './verify-budget';
import { verifyCacheConcurrency } from './verify-cache-concurrency';
import {
  activeProfile,
  applyProfileEnv,
  suiteDeadlineSeconds,
  verifyAggregatorTasks,
} from './verify-profile';
import { readTaskCosts } from './verify-task-costs';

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

const PLATFORM_KEY_PATH = join(REPO_ROOT, 'turbo-platform-key.json');

export const REPLAY_BUDGET_ENV = 'QUINT_REPLAY_TRACES';

export function writePlatformCacheKey(): void {
  writeHostKey(REPO_ROOT);
  const key = {
    platform: process.platform,
    arch: process.arch,
    bun: Bun.version,
    chrome: visualBrowserVersion(),
  };
  writeFileSync(PLATFORM_KEY_PATH, `${JSON.stringify(key, null, 2)}\n`);
  writeSpecInputs(REPO_ROOT);
}

function visualBrowserVersion(): string | null {
  const result = capture(
    process.execPath,
    ['run', join(REPO_ROOT, 'apps/product-ts/scripts/browser-version.ts')],
    { cwd: REPO_ROOT }
  );
  if (result.status !== 0)
    throw new Error(`Cannot fingerprint visual renderer: ${result.stderr}`);
  return chromeFingerprint(JSON.parse(result.stdout));
}

function chromeFingerprint(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('chrome' in value))
    throw new Error('Invalid visual renderer fingerprint.');
  const chrome: unknown = value.chrome;
  if (chrome === null || typeof chrome === 'string') return chrome;
  throw new Error('Invalid visual renderer fingerprint.');
}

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

function inGithubActions(): boolean {
  return process.env['GITHUB_ACTIONS'] === 'true';
}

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
      'Run via secrets-run / secrets-auth (Infisical) so local warms upload and CI reuses them.'
  );
  process.exit(1);
}

function warnLocalCacheOnly(hasRemote: boolean): void {
  if (hasRemote) return;
  console.warn(
    'turbo-ci-run: TURBO_TOKEN missing; using local cache only. ' +
      'Run `bun run secrets:pull` so local warms upload to the Vercel Remote Cache.'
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
  console.log(formatDurations(msSince(STARTED), phases));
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
  console.log(
    `turbo-ci-run: cache=${cache} concurrency=${resolveConcurrency()} log-order=${logOrder} deadline=${deadline}` +
      (ui !== undefined ? ` ui=${ui}` : '') +
      creds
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
    planOrNull(fullRunArgs, cache, env, changes)
  );
  if (process.argv.includes(PLAN_FLAG)) exitWithDurations(0);
  const plan = restore && planned ? restoreEveryHit(planned) : planned;
  if (plan !== null && plan.toExecute.length === 0 && !restore) {
    exitWithDurations(finalExitCode({ status: 0, slowRunner, ran: false }));
  }
  await warmInputs(plan, env);
  const runArgs = turboRunArgs(fullRunArgs, plan, restore);
  const flags = turboCiFlags(cache, logOrder, ui);

  const stopHeartbeat = startHeartbeat();
  const status = await timed('turbo', () =>
    runTurbo([...runArgs, ...flags], env, { deadlineSeconds })
  );
  stopHeartbeat();

  killOrphanEsbuildServices({ commandIncludes: REPO_ROOT });
  exitWithDurations(finalExitCode({ status, slowRunner, ran: true }));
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

const LISTED_MISSES = 25;

async function planOrNull(
  runArgs: readonly string[],
  cache: string,
  env: NodeJS.ProcessEnv,
  changes: readonly Change[] | undefined
): Promise<RunPlan | null> {
  const flags = runArgs.filter((arg) => arg.startsWith('-'));
  if (flags.some((flag) => !flag.startsWith('--filter='))) return null;
  const local = localCacheFlag(cache);
  const askRemote = local !== null && readsRemoteCache(cache);
  const dryRunArgs = [
    ...runArgs,
    `--cache=${local ?? cache}`,
    '--framework-inference=false',
  ];
  let plan: RunPlan;
  try {
    plan = await computePlan(dryRunArgs, askRemote, env, changes);
  } catch (error) {
    if (changes !== undefined) throw error;
    console.warn(
      `turbo-ci-run: dry run failed (${String(error)}); running unplanned.`
    );
    return null;
  }
  logPlan(plan);
  return plan;
}

async function computePlan(
  dryRunArgs: readonly string[],
  askRemote: boolean,
  env: NodeJS.ProcessEnv,
  changes: readonly Change[] | undefined
): Promise<RunPlan> {
  let plan =
    changes === undefined
      ? dryRunPlan(dryRunArgs, REPO_ROOT, env)
      : pullRequestPlan(dryRunArgs, env, changes);
  if (askRemote && plan.toExecute.length > 0)
    plan = await resolveRemoteHits(plan, wallArtifactQuery(env));
  if (changes === undefined) return plan;
  return admitChanges(plan, changes);
}

function admitChanges(plan: RunPlan, changes: readonly Change[]): RunPlan {
  const admitted = admitPrMisses(
    plan.toExecute,
    changes,
    readTaskCosts(),
    Number(resolveConcurrency())
  );
  const deferred = plan.toExecute.filter((task) => !admitted.has(task.taskId));
  for (const task of deferred)
    console.log(`  deferred  ${task.taskId} (outside PR compute budget)`);
  return planFromTasks(
    plan.tasks.filter((task) => task.hit || admitted.has(task.taskId))
  );
}

function logPlan(plan: RunPlan): void {
  const cached = plan.tasks.length - plan.toExecute.length;
  console.log(
    `turbo-ci-run: ${String(plan.tasks.length)} tasks — ${String(cached)} cached, ` +
      `${String(plan.toExecute.length)} to execute`
  );
  for (const task of plan.toExecute.slice(0, LISTED_MISSES)) {
    console.log(`  miss  ${task.taskId}`);
  }
  if (plan.toExecute.length > LISTED_MISSES) {
    console.log(
      `  … and ${String(plan.toExecute.length - LISTED_MISSES)} more`
    );
  }
  if (plan.toExecute.length === 0) {
    console.log(
      'turbo-ci-run: every task is a cache hit (a cached result is a passed ' +
        'result for these exact inputs); nothing to run.'
    );
  }
}

function pullRequestPlan(
  dryRunArgs: readonly string[],
  env: NodeJS.ProcessEnv,
  changes: readonly Change[]
): RunPlan {
  const dryRun = captureTurboDryRun(
    dryRunArgs,
    REPO_ROOT,
    env,
    changes.map((change) => change.path)
  );
  const selection = selectPrTasks(dryRun, changes, {
    packages: packageDirectories(REPO_ROOT),
    costs: readTaskCosts(),
  });
  for (const line of describePrSelection(selection, changes)) console.log(line);
  return planFromDryRun({ ...dryRun, tasks: selection.tasks });
}

const HEARTBEAT_MS = 120_000;

function startHeartbeat(): () => void {
  if (!inGithubActions()) return () => undefined;
  const started = process.hrtime.bigint();
  const timer = setInterval(() => {
    const seconds = Number(
      (process.hrtime.bigint() - started) / 1_000_000_000n
    );
    console.log(`turbo-ci-run: still running (${String(seconds)}s)`);
  }, HEARTBEAT_MS);
  return () => clearInterval(timer);
}

function finalExitCode(args: {
  readonly status: number;
  readonly slowRunner: boolean;
  readonly ran: boolean;
}): number {
  const budget = args.ran ? enforceTaskBudgets(args.slowRunner) : 0;
  if (args.status !== 0) return args.status;
  return budget;
}

function enforceTaskBudgets(slowRunner: boolean): number {
  const summary = readLatestRunSummary(REPO_ROOT);
  if (summary === null) {
    console.warn(
      'turbo-ci-run: no turbo run summary found; per-task budgets not verified.'
    );
    return 0;
  }
  const slowest = slowestExecuted(summary, 10);
  if (slowest.length > 0) {
    console.log('turbo-ci-run: slowest tasks that ran');
    for (const row of slowest) {
      console.log(`  ${String(row.seconds).padStart(5)}s  ${row.taskId}`);
    }
  }
  const overruns = findBudgetOverruns(summary, slowRunner);
  if (overruns.length === 0) return 0;
  console.error(formatBudgetOverruns(overruns));
  return 1;
}

type RunTurboOptions = {
  readonly deadlineSeconds: number;
};

function killTree(child: ChildProcess, signal: NodeJS.Signals): void {
  const pid = child.pid;
  if (pid !== undefined) killProcessTree(pid, signal);
}

function armDeadline(
  child: ChildProcess,
  deadlineSeconds: number
): { readonly disarm: () => void; readonly deadlineHit: () => boolean } {
  let deadlineHit = false;
  const forward = (signal: NodeJS.Signals) => () => killTree(child, signal);
  const onInt = forward('SIGINT');
  const onTerm = forward('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  const termAt = Number.isFinite(deadlineSeconds)
    ? setTimeout(() => {
        deadlineHit = true;
        console.error(
          `turbo-ci-run: hard deadline of ${String(deadlineSeconds)}s reached; asking turbo to flush finished cache uploads.`
        );
        if (child.pid !== undefined) {
          console.error(describeRunningTasks(child.pid, REPO_ROOT));
        }
        killTree(child, 'SIGTERM');
      }, deadlineSeconds * 1000)
    : undefined;
  const killAt = Number.isFinite(deadlineSeconds)
    ? setTimeout(
        () => {
          deadlineHit = true;
          console.error(
            `turbo-ci-run: cache flush window of ${String(DEADLINE_FLUSH_MS)}ms elapsed; killing the run.`
          );
          console.error(
            'turbo-ci-run: tasks that finished before the kill are cached, so a ' +
              'rerun resumes from here. Fix a wedged task, or raise the deadline in ' +
              'libs/tools-harness-ts/scripts/verify-budget.ts with the measurement.'
          );
          killTree(child, 'SIGKILL');
        },
        deadlineSeconds * 1000 + DEADLINE_FLUSH_MS
      )
    : undefined;
  return {
    deadlineHit: () => deadlineHit,
    disarm: () => {
      clearTimeout(termAt);
      clearTimeout(killAt);
      process.off('SIGINT', onInt);
      process.off('SIGTERM', onTerm);
    },
  };
}

function runTurbo(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  options: RunTurboOptions
): Promise<number> {
  const child = spawn('turbo', args, {
    stdio: 'inherit',
    env,
    detached: process.platform !== 'win32',
    windowsHide: true,
  });
  const deadline = armDeadline(child, options.deadlineSeconds);
  return new Promise<number>((resolve) => {
    child.on('error', () => {
      deadline.disarm();
      resolve(1);
    });
    child.on('close', (code, signal) => {
      deadline.disarm();
      resolve(
        gateExitCode({
          deadlineHit: deadline.deadlineHit(),
          signal,
          code,
        })
      );
    });
  });
}

if (import.meta.main) {
  await main();
}
