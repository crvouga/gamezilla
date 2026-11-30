import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import {
  type Accessor,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';

import { useSyncEngineInstance } from './sync-engine-context';
import type { WatchSubscription } from './sync-engine-port';

export type QueryResult<T> = {
  /** Current SQLite snapshot (tracked; `[]` until hydrated). */
  readonly rows: Accessor<readonly T[]>;
  /** True until the watch has hydrated once (tracked). */
  readonly isLoading: Accessor<boolean>;
};

function watchKey(query: Sql<unknown>): string {
  return `${query.sql}\u0000${JSON.stringify(query.values)}`;
}

/**
 * Live SQL watch as signals. `query` is an accessor: when its SQL text or
 * parameters change the previous watch is released and a new one attached.
 */
export function createQuery<T extends Record<string, unknown>>(
  query: Accessor<Sql<T>>
): QueryResult<T> {
  const engine = useSyncEngineInstance();
  const key = createMemo(() => watchKey(query()));
  // One watch per key: a changed key releases the watch before it.
  const watch = createMemo(() => {
    key();
    const sub: WatchSubscription<readonly T[]> = untrack(() =>
      engine.watch(query())
    );
    const [changes, setChanges] = createSignal(0);
    onCleanup(sub.subscribe(() => setChanges((count) => count + 1)));
    return { sub, changes };
  });
  const rows = createMemo(() => {
    const current = watch();
    current.changes();
    return current.sub.getSnapshot();
  });
  const hydrated = createMemo(() => {
    const current = watch();
    current.changes();
    return current.sub.getHydrated();
  });

  // Loading until the watch has hydrated. After hydration, empty results are
  // empty: keying off sync status pinned lists on a spinner whenever the
  // first-sync latch briefly read false.
  const isLoading = createMemo(() => !hydrated());

  return { rows, isLoading };
}
