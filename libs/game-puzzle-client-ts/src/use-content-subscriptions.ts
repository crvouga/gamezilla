import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  SubscribeQueriesHandle,
  SyncEngine,
  SyncEngineQuerySubscriptionSpec,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';

function specKey(spec: SyncEngineQuerySubscriptionSpec): string {
  const keys = Object.keys(spec.params).sort();
  const sorted = keys.map((key) => [key, spec.params[key]] as const);
  return `${spec.name}\0${JSON.stringify(sorted)}`;
}

function syncActiveSubscriptions(
  engine: SyncEngine,
  active: Map<string, SubscribeQueriesHandle>,
  specs: readonly SyncEngineQuerySubscriptionSpec[]
): boolean {
  const wanted = new Map<string, SyncEngineQuerySubscriptionSpec>();
  for (const spec of specs) wanted.set(specKey(spec), spec);
  for (const [key, handle] of [...active]) {
    if (!wanted.has(key)) {
      handle.unsubscribe();
      active.delete(key);
    }
  }
  let added = false;
  for (const [key, spec] of wanted) {
    if (!active.has(key)) {
      active.set(key, engine.subscribeQueries([spec]));
      added = true;
    }
  }
  return added;
}

export function useContentSubscriptions(
  readRequests: Accessor<readonly SyncEngineQuerySubscriptionSpec[]>
): Accessor<boolean> {
  const engine = useSyncEngineInstance();
  const requests = createMemo(readRequests, {
    equals: (left, right) => JSON.stringify(left) === JSON.stringify(right),
  });
  const active = new Map<string, SubscribeQueriesHandle>();
  const state = { gen: 0, live: true };
  const [ready, setReady] = createSignal(false);
  onCleanup(() => {
    state.live = false;
    for (const handle of active.values()) handle.unsubscribe();
    active.clear();
  });
  createEffect(requests, (specs) => {
    const added = syncActiveSubscriptions(engine, active, specs);
    const generation = (state.gen += 1);
    if (active.size === 0) {
      setReady(true);
      return;
    }
    if (added) setReady(false);
    void Promise.all([...active.values()].map((sub) => sub.ready)).then(
      (values) => {
        if (state.live && state.gen === generation) {
          setReady(values.every(Boolean));
        }
      }
    );
  });
  return ready;
}
