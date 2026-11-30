import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { Accessor } from 'solid-js';

export function useSpacesListReady(): Accessor<boolean> {
  return useSyncEngine().paintReady;
}
