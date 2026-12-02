import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { fakeSyncEngine } from './fake-sync-engine';

type Row = Readonly<Record<string, unknown>>;

const PROFILE_ROW_KEYS = [
  'id',
  'created_at',
  'username',
  'username_changed_at',
  'avatar_config',
  'account_kind',
] as const;

export type ProfileRowSource = {
  readonly getSnapshot: () => readonly Row[];
  readonly getHydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly onWatch: () => void;
};

// Every row the fake hands out must carry each profile column, so a row that
// is missing one fails loudly instead of reaching a query as the wrong shape.
function isProfileRowsOf<T extends Row>(
  rows: readonly Row[]
): rows is readonly T[] {
  return rows.every((row) => PROFILE_ROW_KEYS.every((key) => key in row));
}

// A sync engine whose only working member is `watch` over the profile row
// query; every other member throws if a test reaches it.
export function profileRowSyncEngine(source: ProfileRowSource): SyncEngine {
  const watch: SyncEngine['watch'] = <T extends Row>(
    _query: Parameters<SyncEngine['watch']>[0]
  ): WatchSubscription<readonly T[]> => {
    source.onWatch();
    return {
      getSnapshot: () => {
        const rows = source.getSnapshot();
        if (!isProfileRowsOf<T>(rows))
          throw new TypeError(
            'fake profile watch rows must carry profile columns'
          );
        return rows;
      },
      getHydrated: source.getHydrated,
      subscribe: source.subscribe,
    };
  };
  return fakeSyncEngine({ watch });
}
