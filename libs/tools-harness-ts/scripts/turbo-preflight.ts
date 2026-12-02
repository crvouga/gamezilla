// @io-wall-ok timers network filesystem process
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { captureTurboDryRun } from './turbo-dry-run';
import {
  type DryRunTask,
  projectTurboDryRun,
  type TurboDryRun,
} from './turbo-dry-run-projection';
import { verifyCacheConcurrency } from './verify-cache-concurrency';

export type PlannedTask = {
  readonly taskId: string;
  readonly hash: string;
  readonly hit: boolean;
  readonly source: 'LOCAL' | 'REMOTE' | null;
  readonly cacheable?: boolean;
  readonly dependencies: readonly string[];
};

export type RunPlan = {
  readonly tasks: readonly PlannedTask[];
  readonly toExecute: readonly PlannedTask[];
  readonly remoteHits: readonly PlannedTask[];
};

const NONEXISTENT = '<NONEXISTENT>';

function toPlannedTask(task: DryRunTask): PlannedTask | null {
  if (task.command === NONEXISTENT) return null;
  if (typeof task.taskId !== 'string' || typeof task.hash !== 'string') {
    throw new Error('turbo --dry=json: task without taskId/hash');
  }
  const cacheable = task.resolvedTaskDefinition?.cache !== false;
  const hit = cacheable && task.cache?.status === 'HIT';
  const source = task.cache?.source;
  return {
    taskId: task.taskId,
    hash: task.hash,
    hit,
    source: hit && (source === 'LOCAL' || source === 'REMOTE') ? source : null,
    cacheable,
    dependencies: Array.isArray(task.dependencies)
      ? task.dependencies.filter(
          (dep): dep is string => typeof dep === 'string'
        )
      : [],
  };
}

const MAX_GRAPH_STEPS = 1_000_000;

function dependencyClosure(
  misses: readonly PlannedTask[],
  byId: ReadonlyMap<string, PlannedTask>
): PlannedTask[] {
  const seen = new Set(misses.map((task) => task.taskId));
  const out: PlannedTask[] = [];
  const stack = misses.flatMap((task) => task.dependencies);
  for (let steps = 0; steps < MAX_GRAPH_STEPS; steps++) {
    const id = stack.pop();
    if (id === undefined) return out;
    if (seen.has(id)) continue;
    seen.add(id);
    const task = byId.get(id);
    if (task === undefined) continue;
    out.push(task);
    stack.push(...task.dependencies);
  }
  throw new Error(
    `turbo-preflight: dependency closure exceeds ${MAX_GRAPH_STEPS} steps`
  );
}

function placeholderEdges(placeholder: DryRunTask): string[] {
  return Array.isArray(placeholder.dependencies)
    ? placeholder.dependencies.filter(
        (dep): dep is string => typeof dep === 'string'
      )
    : [];
}

function realDependenciesOf(
  root: string,
  placeholders: ReadonlyMap<string, DryRunTask>
): readonly string[] {
  if (!placeholders.has(root)) return [root];
  const leaves: string[] = [];
  const expanded = new Set<string>();
  const pending = [root];
  for (let steps = 0; steps < MAX_GRAPH_STEPS; steps++) {
    const id = pending.pop();
    if (id === undefined) return [...new Set(leaves)];
    const placeholder = placeholders.get(id);
    if (placeholder === undefined) {
      leaves.push(id);
      continue;
    }
    if (expanded.has(id)) continue;
    expanded.add(id);
    pending.push(...placeholderEdges(placeholder).reverse());
  }
  throw new Error(
    `turbo-preflight: placeholder dependencies of ${root} exceed ${MAX_GRAPH_STEPS} steps`
  );
}

function dependencyExpander(
  placeholders: ReadonlyMap<string, DryRunTask>
): (id: string) => readonly string[] {
  const expanded = new Map<string, readonly string[]>();
  return (id) => {
    const cached = expanded.get(id);
    if (cached !== undefined) return cached;
    const real = realDependenciesOf(id, placeholders);
    expanded.set(id, real);
    return real;
  };
}

export function planFromDryRun(json: string | TurboDryRun): RunPlan {
  const parsed = typeof json === 'string' ? projectTurboDryRun([json]) : json;
  if (!Array.isArray(parsed.tasks)) {
    throw new Error('turbo --dry=json: missing tasks array');
  }
  const placeholders = new Map(
    parsed.tasks
      .filter((task) => task.command === NONEXISTENT)
      .map((task) => [task.taskId, task])
  );
  const realDependencies = dependencyExpander(placeholders);
  const tasks = parsed.tasks
    .map(toPlannedTask)
    .filter((task): task is PlannedTask => task !== null)
    .map((task) => ({
      ...task,
      dependencies: [...new Set(task.dependencies.flatMap(realDependencies))],
    }));
  return planFromTasks(tasks);
}

export function planFromTasks(tasks: readonly PlannedTask[]): RunPlan {
  const toExecute = tasks.filter((task) => !task.hit);
  const byId = new Map(tasks.map((task) => [task.taskId, task]));
  return {
    tasks,
    toExecute,
    remoteHits: dependencyClosure(toExecute, byId).filter(
      (task) => task.hit && task.source === 'REMOTE'
    ),
  };
}

export function restoreEveryHit(plan: RunPlan): RunPlan {
  return {
    ...plan,
    remoteHits: plan.tasks.filter(
      (task) => task.hit && task.source === 'REMOTE'
    ),
  };
}

export function localCacheFlag(cache: string): string | null {
  const local = cache.split(',').find((part) => part.startsWith('local:'));
  return local === undefined || local === 'local:' ? null : local;
}

export function readsRemoteCache(cache: string): boolean {
  return cache
    .split(',')
    .some(
      (part) =>
        part.startsWith('remote:') && part.slice('remote:'.length).includes('r')
    );
}

export async function resolveRemoteHits(
  plan: RunPlan,
  query: (hashes: readonly string[]) => Promise<ReadonlySet<string>>
): Promise<RunPlan> {
  const hashes = new Set(
    plan.toExecute
      .filter((task) => task.cacheable !== false)
      .map((task) => task.hash)
  );
  if (!hashes.size) return plan;
  const found = await query([...hashes]).catch(() => new Set<string>());
  if (!found.size) return plan;
  return planFromTasks(
    plan.tasks.map((task) =>
      !task.hit && task.cacheable !== false && found.has(task.hash)
        ? { ...task, hit: true, source: 'REMOTE' as const }
        : task
    )
  );
}

export function artifactUrl(api: string, team: string, hash?: string): string {
  const param = team.startsWith('team_') ? 'teamId' : 'slug';
  const suffix = hash ? `/${hash}` : '';
  return `${api.replace(/\/+$/, '')}/v8/artifacts${suffix}?${param}=${encodeURIComponent(team)}`;
}

const REMOTE_LOOKUP_TIMEOUT_MS = 10_000;
const RATE_LIMIT_ATTEMPTS = 6;
const RATE_LIMIT_MAX_WAIT_MS = 8_000;

function rateLimitWaitMs(res: Response, attempt: number): number {
  const after = Number(res.headers.get('retry-after'));
  const wait =
    Number.isFinite(after) && after > 0
      ? after * 1000
      : 250 * 2 ** (attempt - 1);
  return Math.min(wait, RATE_LIMIT_MAX_WAIT_MS);
}

export async function retryRateLimited(
  request: () => Promise<Response>,
  sleep: (ms: number) => Promise<unknown> = Bun.sleep,
  attempts: number = RATE_LIMIT_ATTEMPTS
): Promise<Response> {
  for (let attempt = 1; attempt < attempts; attempt++) {
    const res = await request();
    if (res.status !== 429) return res;
    await sleep(rateLimitWaitMs(res, attempt));
  }
  return request();
}

function isArtifact(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !('error' in value) &&
    'size' in value &&
    typeof value.size === 'number' &&
    value.size >= 0 &&
    'taskDurationMs' in value &&
    typeof value.taskDurationMs === 'number'
  );
}

const MAX_LOOKUP_STEPS = 1_000_000;
const LOOKUP_BATCH_SIZE = 32;
const LOOKUP_BATCHES_PER_WAVE = 4;

function fetchLookup(
  url: string,
  env: NodeJS.ProcessEnv,
  hashes: readonly string[]
): Promise<Response | null> {
  return retryRateLimited(() =>
    fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env['TURBO_TOKEN'] ?? ''}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ hashes }),
      signal: AbortSignal.timeout(REMOTE_LOOKUP_TIMEOUT_MS),
    })
  ).catch(() => null);
}

async function responseEntries(
  res: Response | null
): Promise<Map<string, unknown>> {
  const data: unknown = res?.ok ? await res.json().catch(() => null) : null;
  return new Map(
    Object.entries(typeof data === 'object' && data !== null ? data : {})
  );
}

function observedStatus(
  res: Response | null,
  hit: boolean,
  entry: unknown
): number {
  if (res?.ok) return hit ? 200 : entry === null ? 404 : 0;
  return res?.status ?? 0;
}

async function recordChunk(
  chunk: readonly string[],
  res: Response | null,
  observe: ((status: number, hash: string) => void) | undefined
): Promise<string[]> {
  const entries = await responseEntries(res);
  const hits: string[] = [];
  for (const hash of chunk) {
    const entry: unknown = entries.get(hash);
    const hit = isArtifact(entry);
    if (hit) hits.push(hash);
    observe?.(observedStatus(res, hit, entry), hash);
  }
  return hits;
}

async function lookupBatch(
  url: string,
  env: NodeJS.ProcessEnv,
  hashes: readonly string[],
  observe: ((status: number, hash: string) => void) | undefined
): Promise<Set<string>> {
  const found = new Set<string>();
  const pending: (readonly string[])[] = [hashes];
  for (let steps = 0; steps < MAX_LOOKUP_STEPS; steps++) {
    const chunk = pending.pop();
    if (chunk === undefined) return found;
    const res = await fetchLookup(url, env, chunk);
    if (res?.status === 400 && chunk.length > 1) {
      const middle = Math.ceil(chunk.length / 2);
      pending.push(chunk.slice(middle), chunk.slice(0, middle));
      continue;
    }
    for (const hit of await recordChunk(chunk, res, observe)) found.add(hit);
  }
  throw new Error(
    `turbo-preflight: artifact lookup exceeds ${MAX_LOOKUP_STEPS} steps`
  );
}

export function wallArtifactQuery(
  env: NodeJS.ProcessEnv,
  observe?: (status: number, hash: string) => void
): (hashes: readonly string[]) => Promise<ReadonlySet<string>> {
  const url = artifactUrl(env['TURBO_API'] ?? '', env['TURBO_TEAM'] ?? '');
  return async (hashes) => {
    const found = new Set<string>();
    const waveSize = LOOKUP_BATCH_SIZE * LOOKUP_BATCHES_PER_WAVE;
    const waves = Math.ceil(hashes.length / waveSize);
    for (let wave = 0; wave < waves; wave++) {
      const requests: Promise<ReadonlySet<string>>[] = [];
      for (let slot = 0; slot < LOOKUP_BATCHES_PER_WAVE; slot++) {
        const from = wave * waveSize + slot * LOOKUP_BATCH_SIZE;
        if (from >= hashes.length) break;
        requests.push(
          lookupBatch(
            url,
            env,
            hashes.slice(from, from + LOOKUP_BATCH_SIZE),
            observe
          )
        );
      }
      for (const entries of await Promise.all(requests))
        for (const hash of entries) found.add(hash);
    }
    return found;
  };
}

export type PrefetchIo = {
  readonly fetchArtifact: (hash: string) => Promise<Uint8Array | null>;
  readonly exists: (path: string) => boolean;
  readonly writeFile: (path: string, data: Uint8Array | string) => void;
};

export type PrefetchResult = {
  readonly fetched: number;
  readonly failed: number;
};

export async function prefetchArtifacts(
  hashes: readonly string[],
  cacheDir: string,
  io: PrefetchIo,
  concurrency: number
): Promise<PrefetchResult> {
  const unique = [...new Set(hashes)];
  const queue = unique.values();
  let fetched = 0;
  let failed = 0;
  async function worker(): Promise<void> {
    for (const hash of queue) {
      const ok = await prefetchOne(hash, cacheDir, io);
      if (ok) fetched += 1;
      else failed += 1;
    }
  }
  const workers = Math.max(1, Math.min(concurrency, unique.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return { fetched, failed };
}

async function prefetchOne(
  hash: string,
  cacheDir: string,
  io: PrefetchIo
): Promise<boolean> {
  const tarPath = join(cacheDir, `${hash}.tar.zst`);
  const metaPath = join(cacheDir, `${hash}-meta.json`);
  if (io.exists(tarPath) && io.exists(metaPath)) return true;
  try {
    const bytes = await io.fetchArtifact(hash);
    if (bytes === null) return false;
    io.writeFile(tarPath, bytes);
    io.writeFile(metaPath, JSON.stringify({ hash, duration: 0 }));
    return true;
  } catch {
    return false;
  }
}

export function resolveTurboCacheDir(
  repoRoot: string,
  env: NodeJS.ProcessEnv
): string {
  const fromEnv = env['TURBO_CACHE_DIR']?.trim() ?? '';
  if (fromEnv !== '') return resolve(repoRoot, fromEnv);
  const commonDir = execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: repoRoot, encoding: 'utf8' }
  ).trim();
  return join(dirname(commonDir), '.turbo', 'cache');
}

export function dryRunPlan(
  turboArgs: readonly string[],
  repoRoot: string,
  env: NodeJS.ProcessEnv
): RunPlan {
  return planFromDryRun(captureTurboDryRun(turboArgs, repoRoot, env));
}

const PREFETCH_CONCURRENCY = 32;
const PREFETCH_TIMEOUT_MS = 30_000;

export function wallPrefetchIo(
  env: NodeJS.ProcessEnv,
  cacheDir: string,
  timeoutMs: number = PREFETCH_TIMEOUT_MS
): PrefetchIo {
  const api = env['TURBO_API'] ?? '';
  const team = env['TURBO_TEAM'] ?? '';
  const token = env['TURBO_TOKEN'] ?? '';
  mkdirSync(cacheDir, { recursive: true });
  return {
    fetchArtifact: async (hash) => {
      const res = await retryRateLimited(() =>
        fetch(artifactUrl(api, team, hash), {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(timeoutMs),
        })
      );
      if (!res.ok) return null;
      return new Uint8Array(await res.arrayBuffer());
    },
    exists: existsSync,
    writeFile: (path, data) => writeFileSync(path, data),
  };
}

export async function prefetchRemoteHits(
  plan: RunPlan,
  repoRoot: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number = PREFETCH_TIMEOUT_MS
): Promise<void> {
  if (plan.remoteHits.length === 0) return;
  const cacheDir = resolveTurboCacheDir(repoRoot, env);
  const result = await prefetchArtifacts(
    plan.remoteHits.map((task) => task.hash),
    cacheDir,
    wallPrefetchIo(env, cacheDir, timeoutMs),
    verifyCacheConcurrency(env, PREFETCH_CONCURRENCY)
  );
  process.stdout.write(
    `turbo-ci-run: prefetched ${String(result.fetched)} remote cache hit(s) into ${cacheDir}` +
      (result.failed > 0
        ? ` (${String(result.failed)} left for turbo to fetch)`
        : '') +
      '\n'
  );
}
