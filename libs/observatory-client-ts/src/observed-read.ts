import type {
  QueryState,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

export type ObservedRead<T> = {
  readonly value: T | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
};

function isWorking(sync: SyncState): boolean {
  return sync.kind === 'synced' || sync.kind === 'refreshing';
}

function lastReadFailed(sync: SyncState): boolean {
  return (
    sync.kind === 'failed' ||
    sync.kind === 'offline' ||
    sync.kind === 'retrying'
  );
}

export function observedRead<T>(state: QueryState<T>): ObservedRead<T> {
  switch (state.availability) {
    case 'reading':
      return { value: undefined, loading: true, failed: false };
    case 'denied':
      return { value: undefined, loading: false, failed: true };
    case 'not_downloaded':
      return {
        value: undefined,
        loading: isWorking(state.sync),
        failed: lastReadFailed(state.sync),
      };
    case 'available':
      return {
        value: state.value,
        loading: state.sync.kind === 'refreshing',
        failed: lastReadFailed(state.sync),
      };
  }
}
