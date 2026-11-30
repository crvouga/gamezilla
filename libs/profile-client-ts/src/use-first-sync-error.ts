import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { Accessor } from 'solid-js';

export function useFirstSyncError(): Accessor<boolean> {
  const engine = useSyncEngine();
  return () => {
    const status = engine.status();
    return !status.hasEverSynced && status.lastError !== null;
  };
}
