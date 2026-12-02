import type { OnlineNowFilter } from '@libs/observatory-shared-ts/live-session';
import {
  type OnlineNowEntry,
  onlineNow,
} from '@libs/observatory-shared-ts/online-now-query';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';
import { observedRead } from './observed-read';

export type OnlineNowRead = {
  readonly entries: Accessor<readonly OnlineNowEntry[] | undefined>;
  readonly loading: Accessor<boolean>;
  readonly failed: Accessor<boolean>;
  readonly retry: () => void;
};

export function useOnlineNow(filter: Accessor<OnlineNowFilter>): OnlineNowRead {
  const engine = useSyncEngine();
  const state = createQuery(onlineNow, () => ({ filter: filter() }));
  const read = createMemo(() => observedRead(state()));
  return {
    entries: () => read().value?.entries,
    loading: () => read().loading,
    failed: () => read().failed,
    retry: () => void engine.refreshQueries(),
  };
}
