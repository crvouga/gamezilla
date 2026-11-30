import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { Accessor } from 'solid-js';

export function useFirstSyncFailed(): Accessor<boolean> {
  const { status } = useSyncEngine();
  return () => !status().hasEverSynced && status().lastError !== null;
}
