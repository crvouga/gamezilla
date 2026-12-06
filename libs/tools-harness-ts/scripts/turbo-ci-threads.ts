export const REPLAY_BUDGET_ENV = 'QUINT_REPLAY_TRACES';

const HEALTH_TASK = 'health';
const TURBO_CACHE_RE = /^(local|remote):(r|rw|w)?(,(local|remote):(r|rw|w)?)?$/;
const TURBO_UI_VALUES = new Set(['tui', 'stream']);
const DEFAULT_CACHE = 'local:rw,remote:rw';
const LOCAL_ONLY_CACHE = 'local:rw';

export type RunMode = 'health' | 'plain';

export function resolveRunMode(rawTaskArgs: readonly string[]): RunMode {
  return rawTaskArgs.includes(HEALTH_TASK) ? 'health' : 'plain';
}

export function runModeFlags(mode: RunMode): readonly string[] {
  return mode === 'health'
    ? ['--only', '--continue=dependencies-successful']
    : [];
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

export function prTaskThreads(
  cpus: number,
  concurrency: number,
  taskCount: number
): number {
  const active = Math.max(1, Math.min(concurrency, taskCount));
  return Math.max(1, Math.floor(cpus / active));
}

export function applyPrThreadBudget(options: {
  readonly stage: string | undefined;
  readonly plan: { readonly toExecute: readonly unknown[] } | null;
  readonly cpus: number;
  readonly concurrency: number;
  readonly env: NodeJS.ProcessEnv;
}): void {
  const { stage, plan, cpus, concurrency, env } = options;
  if (stage !== 'pr' || plan === null || plan.toExecute.length === 0) return;
  const threads = String(
    prTaskThreads(cpus, concurrency, plan.toExecute.length)
  );
  env['RAYON_NUM_THREADS'] = threads;
  env['VERIFY_LINT_THREADS'] = threads;
  env['GOMAXPROCS'] = threads;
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
