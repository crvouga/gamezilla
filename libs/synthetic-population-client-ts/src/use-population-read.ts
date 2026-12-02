import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { type Accessor, createMemo } from 'solid-js';
import { populationReadOf } from './population-read';

export function usePopulationRead<D extends ObservableQuery>(
  definition: D,
  params: Accessor<QueryParams<D>>
) {
  const engine = useSyncEngine();
  const state = createQuery(definition, params);
  const read = createMemo(() => populationReadOf(state()));
  return {
    shown: (): QueryValue<D> | undefined => read().value,
    loading: () => read().loading,
    failed: () => read().failed,
    reread: () => engine.refreshQueries(),
  };
}
