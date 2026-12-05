import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import type {
  AnyServerMutation,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type { OperationSelection } from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import {
  type Accessor,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  useContext,
} from 'solid-js';
import {
  observeQueryRead,
  resolveScreenQueryOpening,
  ScreenQueryOpening,
} from './screen-query-opening';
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
  const timers = resolveScreenQueryOpening(useContext(ScreenQueryOpening));
  const key = createMemo(() => watchKey(query()));
  const watch = createMemo(() => {
    key();
    const sub: WatchSubscription<readonly T[]> = untrack(() =>
      engine.watch(query())
    );
    const changes = observeQueryRead(sub.subscribe, sub.getHydrated, timers);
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
  const timers = resolveScreenQueryOpening(useContext(ScreenQueryOpening));
  const key = createMemo(() => canonicalJson(params()));
  const watch = createMemo(() => {
    key();
    const sub = untrack(() => engine.openQuery(def, params()));
    const changes = observeQueryRead(
      sub.subscribe,
      () => sub.getSnapshot().availability !== 'reading',
      timers
    );
    return { sub, changes };
  });
  return createMemo(() => {
    const current = watch();
    current.changes();
    return current.sub.getSnapshot();
  });
}

export function createQuery<T extends Record<string, unknown>>(
  query: Accessor<Sql<T>>
): QueryResult<T>;
export function createQuery<D extends ObservableQuery>(
  def: D,
  params: Accessor<QueryParams<D>>
): Accessor<QueryState<QueryValue<D>>>;
export function createQuery(
  first: Accessor<Sql<Record<string, unknown>>> | ObservableQuery,
  params?: Accessor<QueryParams<ObservableQuery>>
): unknown {
  if (params === undefined && typeof first === 'function')
    return createSqlQuery(first);
  if (typeof first === 'function')
    assert.fail(
      'createQuery takes a definition with params, not a query accessor',
      {
        hasParams: params !== undefined,
      }
    );
  return createDefinedQuery(first, present(params, 'query params'));
}

export function useMutationOutcome<D extends AnyServerMutation>(
  def: D,
  selection?: Accessor<OperationSelection>
): Accessor<OperationOutcome<MutationResult<D>> | null | undefined> {
  const engine = useSyncEngineInstance();
  const watch = createMemo(() => {
    const chosen = selection?.() ?? {};
    const sub = untrack(() => engine.openOperation(def, chosen));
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
