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
  readonly rows: Accessor<readonly T[]>;
  readonly isLoading: Accessor<boolean>;
};

function watchKey(query: Sql<unknown>): string {
  return `${query.sql}\u0000${JSON.stringify(query.values)}`;
}

export function createQuery<T extends Record<string, unknown>>(
  query: Accessor<Sql<T>>
): QueryResult<T> {
  const engine = useSyncEngineInstance();
  const key = createMemo(() => watchKey(query()));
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

  const isLoading = createMemo(() => !hydrated());

  return { rows, isLoading };
}
