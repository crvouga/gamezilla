import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { type Accessor, createEffect, createMemo, onCleanup } from 'solid-js';

const MAX_SYNCED_PROFILES = 200;

type ProfilePool = {
  readonly callers: Map<symbol, readonly string[]>;
  readonly active: Map<string, { readonly unsubscribe: () => void }>;
};

const ENGINE_POOLS = new WeakMap<object, ProfilePool>();

function poolFor(engine: object): ProfilePool {
  const existing = ENGINE_POOLS.get(engine);
  if (existing !== undefined) return existing;
  const created: ProfilePool = { callers: new Map(), active: new Map() };
  ENGINE_POOLS.set(engine, created);
  return created;
}

function chunkIds(list: readonly string[]): string[][] {
  return Array.from(
    { length: Math.ceil(list.length / MAX_SYNCED_PROFILES) },
    (_, index) =>
      list.slice(index * MAX_SYNCED_PROFILES, (index + 1) * MAX_SYNCED_PROFILES)
  );
}

function mergedIds(callers: ReadonlyMap<symbol, readonly string[]>): string[] {
  const all = new Set<string>();
  for (const list of callers.values()) {
    for (const id of list) all.add(id);
  }
  return [...all].sort();
}

type ProfileSubscriber = Pick<SyncEngine, 'subscribeQuery'>;

function syncProfilePool(engine: ProfileSubscriber, pool: ProfilePool): void {
  const nextChunks = new Map<string, string[]>();
  for (const chunk of chunkIds(mergedIds(pool.callers))) {
    nextChunks.set(chunk.join('\0'), chunk);
  }
  for (const [key, handle] of [...pool.active]) {
    if (!nextChunks.has(key)) {
      handle.unsubscribe();
      pool.active.delete(key);
    }
  }
  for (const [key, ids] of nextChunks) {
    if (!pool.active.has(key)) {
      pool.active.set(key, engine.subscribeQuery(profilesByIds.name, { ids }));
    }
  }
}

export function useSyncedProfiles(ids: Accessor<readonly string[]>): void {
  const engine = useSyncEngineInstance();
  const pool = poolFor(engine);
  const token = Symbol('useSyncedProfiles');
  const wanted = createMemo(
    () => [...new Set(ids().filter((id) => id.length > 0))].sort(),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  onCleanup(() => {
    pool.callers.delete(token);
    syncProfilePool(engine, pool);
  });
  createEffect(
    () => wanted(),
    (list) => {
      pool.callers.set(token, list);
      syncProfilePool(engine, pool);
    }
  );
}
