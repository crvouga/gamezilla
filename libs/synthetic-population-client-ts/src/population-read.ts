import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

export type PopulationRead<T> = {
  readonly value: T | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
};

export function populationReadOf<T>(state: QueryState<T>): PopulationRead<T> {
  switch (state.availability) {
    case 'reading':
      return { value: undefined, loading: true, failed: false };
    case 'denied':
      return { value: undefined, loading: false, failed: true };
    case 'not_downloaded': {
      const waiting =
        state.sync.kind === 'synced' || state.sync.kind === 'refreshing';
      return { value: undefined, loading: waiting, failed: !waiting };
    }
    case 'available':
      return {
        value: state.value,
        loading: state.sync.kind === 'refreshing',
        failed: state.sync.kind === 'failed',
      };
  }
}
