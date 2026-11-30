import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { profileFinishedMatchesSql } from '@libs/game-matchmaking-shared-ts/profile-finished-matches';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';

/** A person's completed matches, kept readable offline after their first sync. */
export function useProfileFinishedMatches() {
  const myId = useMyId();
  const engine = useSyncEngine();
  const query = createQuery(() => profileFinishedMatchesSql(myId()));
  const status = (): 'loading' | 'failed' | 'ready' => {
    if (!engine.paintReady() || query.isLoading()) return 'loading';
    if (query.rows().length === 0 && !engine.status().hasEverSynced)
      return engine.status().lastError === null ? 'loading' : 'failed';
    return 'ready';
  };
  return {
    myId,
    matches: query.rows,
    status,
    retry: () => void engine.refreshQueries(),
  };
}
