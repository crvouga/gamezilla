import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';

const MAX_SYNCED_PROFILES = 200;

type ActiveChunk = {
  readonly ids: ReadonlySet<string>;
  readonly unsubscribe: () => void;
  settled: boolean;
};

type ProfilePool = {
  readonly callers: Map<symbol, readonly string[]>;
  readonly active: Map<string, ActiveChunk>;
  readonly listeners: Set<() => void>;
};

const ENGINE_POOLS = new WeakMap<object, ProfilePool>();

function poolFor(engine: object): ProfilePool {
  const existing = ENGINE_POOLS.get(engine);
  if (existing !== undefined) return existing;
  const created: ProfilePool = {
    callers: new Map(),
    active: new Map(),
    listeners: new Set(),
  };
  ENGINE_POOLS.set(engine, created);
  return created;
}

function notifyPoolListeners(pool: ProfilePool): void {
  for (const listener of [...pool.listeners]) listener();
}

function allIdsSettled(pool: ProfilePool, ids: readonly string[]): boolean {
  if (ids.length === 0) return false;
  for (const id of ids) {
    let found = false;
    for (const chunk of pool.active.values()) {
      if (chunk.settled && chunk.ids.has(id)) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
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
  for (const [key, entry] of [...pool.active]) {
    if (!nextChunks.has(key)) {
      entry.unsubscribe();
      pool.active.delete(key);
    }
  }
  for (const [key, ids] of nextChunks) {
    if (pool.active.has(key)) continue;
    const handle = engine.subscribeQuery(profilesByIds.name, { ids });
    const entry: ActiveChunk = {
      ids: new Set(ids),
      unsubscribe: handle.unsubscribe,
      settled: false,
    };
    pool.active.set(key, entry);
    void handle.waitForFirstSync().then(() => {
      if (pool.active.get(key) !== entry) return;
      entry.settled = true;
      notifyPoolListeners(pool);
    });
  }
  notifyPoolListeners(pool);
}

export function useSyncedProfiles(
  ids: Accessor<readonly string[]>
): Accessor<boolean> {
  const engine = useSyncEngineInstance();
  const pool = poolFor(engine);
  const token = Symbol('useSyncedProfiles');
  const [settledKey, setSettledKey] = createSignal('');
  const wanted = createMemo(
    () => [...new Set(ids().filter((id) => id.length > 0))].sort(),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  let currentList: readonly string[] = [];
  const onPoolChange = () => {
    if (allIdsSettled(pool, currentList)) setSettledKey(currentList.join('\0'));
  };
  pool.listeners.add(onPoolChange);
  onCleanup(() => {
    pool.listeners.delete(onPoolChange);
    pool.callers.delete(token);
    syncProfilePool(engine, pool);
  });
  createEffect(
    () => wanted(),
    (list) => {
      currentList = list;
      pool.callers.set(token, list);
      syncProfilePool(engine, pool);
    }
  );
  return () => {
    const list = wanted();
    return list.length > 0 && settledKey() === list.join('\0');
  };
}
