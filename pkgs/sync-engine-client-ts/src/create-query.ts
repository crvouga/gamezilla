import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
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

function createSqlQuery<T extends Record<string, unknown>>(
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

function createDefinedQuery<D extends ObservableQuery>(
  def: D,
  params: Accessor<QueryParams<D>>
): Accessor<QueryState<QueryValue<D>>> {
  const engine = useSyncEngineInstance();
  const key = createMemo(() => canonicalJson(params()));
  const watch = createMemo(() => {
    key();
    const sub = untrack(() => engine.openQuery(def, params()));
    const [changes, setChanges] = createSignal(0);
    onCleanup(sub.subscribe(() => setChanges((count) => count + 1)));
    return { sub, changes };
  });
  return createMemo(() => {
    const current = watch();
    current.changes();
    return current.sub.getSnapshot();
  });
}

type SqlQueryAccessor = Accessor<Sql<Record<string, unknown>>>;

export function createQuery<T extends Record<string, unknown>>(
  query: Accessor<Sql<T>>
): QueryResult<T>;
export function createQuery<D extends ObservableQuery>(
  def: D,
  params: Accessor<QueryParams<D>>
): Accessor<QueryState<QueryValue<D>>>;
export function createQuery(
  first: SqlQueryAccessor | ObservableQuery,
  params?: Accessor<unknown>
): unknown {
  if (typeof first === 'function' && params === undefined)
    return createSqlQuery(first);
  if (typeof first === 'function')
    throw new TypeError('createQuery: a SQL query takes no params');
  return createDefinedQuery(first, present(params, 'query params'));
}
