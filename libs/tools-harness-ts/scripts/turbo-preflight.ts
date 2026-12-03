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

function dependencyClosure(
  misses: readonly PlannedTask[],
  byId: ReadonlyMap<string, PlannedTask>
): PlannedTask[] {
  const seen = new Set(misses.map((task) => task.taskId));
  const out: PlannedTask[] = [];
  const stack = misses.flatMap((task) => task.dependencies);
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const task = byId.get(id);
    if (task === undefined) continue;
    out.push(task);
    stack.push(...task.dependencies);
  }
  return out;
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
  const expanded = new Map<string, readonly string[]>();
  function realDependencies(id: string): readonly string[] {
    const placeholder = placeholders.get(id);
    if (!placeholder) return [id];
    const cached = expanded.get(id);
    if (cached) return cached;
    const edges = Array.isArray(placeholder.dependencies)
      ? placeholder.dependencies.filter(
          (dep): dep is string => typeof dep === 'string'
        )
      : [];
    const real = [...new Set(edges.flatMap(realDependencies))];
    expanded.set(id, real);
    return real;
  }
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

export async function retryRateLimited(
  request: () => Promise<Response>,
  sleep: (ms: number) => Promise<unknown> = Bun.sleep,
  attempts: number = RATE_LIMIT_ATTEMPTS
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await request();
    if (res.status !== 429 || attempt >= attempts) return res;
    const after = Number(res.headers.get('retry-after'));
    const wait =
      Number.isFinite(after) && after > 0
        ? after * 1000
        : 250 * 2 ** (attempt - 1);
    await sleep(Math.min(wait, RATE_LIMIT_MAX_WAIT_MS));
  }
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

export function wallArtifactQuery(
  env: NodeJS.ProcessEnv,
  observe?: (status: number, hash: string) => void
): (hashes: readonly string[]) => Promise<ReadonlySet<string>> {
  const url = artifactUrl(env['TURBO_API'] ?? '', env['TURBO_TEAM'] ?? '');
  async function batch(hashes: readonly string[]): Promise<Set<string>> {
    const res = await retryRateLimited(() =>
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
    if (res?.status === 400 && hashes.length > 1) {
      const middle = Math.ceil(hashes.length / 2);
      const left = await batch(hashes.slice(0, middle));
      return left.union(await batch(hashes.slice(middle)));
    }
    const data: unknown = res?.ok ? await res.json().catch(() => null) : null;
    const entries = new Map(
      Object.entries(typeof data === 'object' && data !== null ? data : {})
    );
    const found = new Set<string>();
    for (const hash of hashes) {
      const entry: unknown = entries.get(hash);
      const hit = isArtifact(entry);
      if (hit) found.add(hash);
      observe?.(
        res?.ok ? (hit ? 200 : entry === null ? 404 : 0) : (res?.status ?? 0),
        hash
      );
    }
    return found;
  }
  return async (hashes) => {
    const found = new Set<string>();
    const batchSize = 32;
    const waveSize = 4 * batchSize;
    for (let start = 0; start < hashes.length; start += waveSize) {
      const requests = [];
      for (
        let i = start;
        i < Math.min(start + waveSize, hashes.length);
        i += batchSize
      )
        requests.push(batch(hashes.slice(i, i + batchSize)));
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
  let next = 0;
  let fetched = 0;
  let failed = 0;
  async function worker(): Promise<void> {
    while (next < unique.length) {
      const hash = unique[next] as string;
      next += 1;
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
  console.log(
    `turbo-ci-run: prefetched ${String(result.fetched)} remote cache hit(s) into ${cacheDir}` +
      (result.failed > 0
        ? ` (${String(result.failed)} left for turbo to fetch)`
        : '')
  );
}
