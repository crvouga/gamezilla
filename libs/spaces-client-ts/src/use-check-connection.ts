import {
  CONNECTION_CHECK_BUDGET_MS,
  onlineAfterRefresh,
} from '@libs/spaces-shared-ts/answer-connection';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useOptionalOriginAvailability } from '@pkgs/http-client-client-ts/solid';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';

/**
 * Spaces are live and shared, so starting or joining one needs the server.
 * Asks it (one query sweep) instead of trusting a status that only learns of
 * a lost connection on the next failed request. The sweep has a deadline:
 * one that never finishes must not leave the button on "Joining…".
 */
export function useCheckConnection(): () => Promise<boolean> {
  const engine = useSyncEngineInstance();
  const timers = useTimers();
  const origin = useOptionalOriginAvailability();
  return () =>
    onlineAfterRefresh({
      originAnswered: (giveUp) =>
        origin?.waitUntilAvailable(giveUp) ?? Promise.resolve(),
      refresh: () => engine.refreshQueries(),
      online: () => engine.status.getSnapshot().online,
      budgetMs: CONNECTION_CHECK_BUDGET_MS,
      schedule: (ms, run) => {
        const handle = timers.setTimeout(run, ms);
        return () => {
          timers.clearTimeout(handle);
        };
      },
    });
}
