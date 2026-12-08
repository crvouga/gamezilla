import type { Timers } from '@pkgs/clock-shared-ts/types';
import { validateSync } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  ExternalRead,
  ExternalReadOptions,
  ExternalReads,
} from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';

export type { ExternalReads };

const DEFAULT_EXTERNAL_TIMEOUT_MS = 5_000;
const DEFAULT_EXTERNAL_FAILURE_BACKOFF_MS = 5_000;
const DEFAULT_EXTERNAL_CONCURRENCY = 8;
const DEFAULT_EXTERNAL_ENTRIES = 512;

type Cached = { readonly value: unknown; readonly asOfMs: number };

export type ExternalReadsDeps = {
  readonly now: () => number;
  readonly timers: Timers;
  readonly maxConcurrent?: number;
  readonly maxEntries?: number;
  readonly failureBackoffMs?: number;
};

type State = {
  readonly deps: ExternalReadsDeps;
  readonly cache: Map<string, Cached>;
  readonly inflight: Map<string, Promise<Cached>>;
  readonly blockedUntil: Map<string, number>;
};

function retryAfterOf(error: unknown, fallbackMs: number): number {
  const hinted =
    typeof error === 'object' && error !== null && 'retryAfterMs' in error
      ? error.retryAfterMs
      : undefined;
  return typeof hinted === 'number' && Number.isFinite(hinted) && hinted > 0
    ? hinted
    : fallbackMs;
}

function backoffOf(state: State): number {
  return state.deps.failureBackoffMs ?? DEFAULT_EXTERNAL_FAILURE_BACKOFF_MS;
}

function remember(state: State, key: string, entry: Cached): void {
  state.cache.delete(key);
  state.cache.set(key, entry);
  const limit = state.deps.maxEntries ?? DEFAULT_EXTERNAL_ENTRIES;
  if (state.cache.size <= limit) return;
  const oldest = state.cache.keys().next();
  if (!oldest.done) state.cache.delete(oldest.value);
}

function checked<T>(
  options: ExternalReadOptions<T>,
  entry: Cached,
  origin: ExternalRead<T>['origin']
): ExternalRead<T> | null {
  const valid = validateSync<T>(options.result, entry.value);
  return valid.ok ? { value: valid.value, asOfMs: entry.asOfMs, origin } : null;
}

function usableStale<T>(
  state: State,
  options: ExternalReadOptions<T>
): ExternalRead<T> | null {
  const entry = state.cache.get(options.key);
  const horizon = options.maxStaleMs ?? 0;
  if (entry === undefined || state.deps.now() - entry.asOfMs > horizon)
    return null;
  return checked(options, entry, 'stale');
}

function start<T>(
  state: State,
  key: string,
  load: () => Promise<T>
): Promise<Cached> {
  const running = load().then(
    (value) => {
      const entry: Cached = { value, asOfMs: state.deps.now() };
      remember(state, key, entry);
      state.blockedUntil.delete(key);
      state.inflight.delete(key);
      return entry;
    },
    (error: unknown) => {
      state.blockedUntil.set(
        key,
        state.deps.now() + retryAfterOf(error, backoffOf(state))
      );
      state.inflight.delete(key);
      throw error;
    }
  );
  state.inflight.set(key, running);
  running.catch(() => undefined);
  return running;
}

function settle<T>(
  state: State,
  options: ExternalReadOptions<T>,
  running: Promise<Cached>
): Promise<ExternalRead<T>> {
  const { timers } = state.deps;
  return new Promise((resolve, reject) => {
    const fallback = (code: string, retryAfterMs: number): void => {
      const stale = usableStale<T>(state, options);
      if (stale !== null) resolve(stale);
      else
        reject(
          new RetryableQueryError(
            code,
            retryAfterMs,
            `External source ${options.key} is unavailable`
          )
        );
    };
    const timer = timers.setTimeout(
      () => fallback('source_slow', 1_000),
      options.timeoutMs ?? DEFAULT_EXTERNAL_TIMEOUT_MS
    );
    running.then(
      (entry) => {
        timers.clearTimeout(timer);
        const fresh = checked(options, entry, 'provider');
        if (fresh === null) fallback('source_invalid', backoffOf(state));
        else resolve(fresh);
      },
      (error: unknown) => {
        timers.clearTimeout(timer);
        fallback('source_unavailable', retryAfterOf(error, backoffOf(state)));
      }
    );
  });
}

function refuse<T>(
  state: State,
  options: ExternalReadOptions<T>,
  refusal: { readonly code: string; readonly retryAfterMs: number }
): Promise<ExternalRead<T>> {
  const stale = usableStale<T>(state, options);
  if (stale !== null) return Promise.resolve(stale);
  return Promise.reject(
    new RetryableQueryError(
      refusal.code,
      refusal.retryAfterMs,
      `External source ${options.key} cannot be read now`
    )
  );
}

function read<T>(
  state: State,
  options: ExternalReadOptions<T>,
  load: () => Promise<T>
): Promise<ExternalRead<T>> {
  const { now } = state.deps;
  const cached = state.cache.get(options.key);
  const fromCache =
    cached !== undefined && now() - cached.asOfMs <= options.maxAgeMs
      ? checked(options, cached, 'cache')
      : null;
  if (fromCache !== null) return Promise.resolve(fromCache);
  const joined = state.inflight.get(options.key);
  if (joined !== undefined) return settle(state, options, joined);
  const blocked = state.blockedUntil.get(options.key) ?? 0;
  if (now() < blocked)
    return refuse(state, options, {
      code: 'source_unavailable',
      retryAfterMs: blocked - now(),
    });
  const limit = state.deps.maxConcurrent ?? DEFAULT_EXTERNAL_CONCURRENCY;
  if (state.inflight.size >= limit)
    return refuse(state, options, { code: 'source_busy', retryAfterMs: 1_000 });
  return settle(state, options, start(state, options.key, load));
}

export function createExternalReads(deps: ExternalReadsDeps): ExternalReads {
  const state: State = {
    deps,
    cache: new Map(),
    inflight: new Map(),
    blockedUntil: new Map(),
  };
  return {
    invalidate: (key) => {
      state.cache.delete(key);
      state.blockedUntil.delete(key);
    },
    read: (options, load) => read(state, options, load),
  };
}
