import { createContext, useContext } from 'solid-js';

export type SyncLocalDataActions = {
  clearLocalDatabaseAndReload: () => Promise<void>;
};

export const SyncLocalDataActionsContext =
  createContext<SyncLocalDataActions | null>(null);

export function useSyncLocalDataActions(): SyncLocalDataActions {
  const v = useContext(SyncLocalDataActionsContext);
  if (v === null) {
    throw new Error(
      'useSyncLocalDataActions: no provider — mount under AppProviders.'
    );
  }
  return v;
}
