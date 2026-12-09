import { useDeviceId } from '@libs/auth-client-ts/use-device-id';
import { closeEndedOpenSessionsMutation } from '@libs/spaces-shared-ts/close-stopped-open-sessions-mutation';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { createEffect } from 'solid-js';

type StoppedSessionRow = {
  readonly space_id: string;
};

export function ReconcileStoppedOpenSessions(): null {
  const { paintReady } = useSyncEngine();
  const deviceId = useDeviceId();
  const mutationClient = useMutationClient();
  const timers = useTimers();
  const runningRef = { current: false };
  const query = createQuery(() =>
    paintReady()
      ? sql<StoppedSessionRow>`
          SELECT o.space_id
          FROM spaces_open_sessions AS o
          INNER JOIN spaces AS s ON s.id = o.space_id
          WHERE o.deleted_at IS NULL
            AND o.device_id = ${deviceId()}
            AND (s.stopped_at IS NOT NULL OR s.ended_at IS NOT NULL)
        `
      : sql<StoppedSessionRow>`
          SELECT space_id FROM spaces_open_sessions WHERE false
        `
  );

  createEffect(
    () => {
      return paintReady() && !query.isLoading() && query.rows().length > 0;
    },
    (due) => {
      if (!due || runningRef.current) return;
      runningRef.current = true;
      let cancelled = false;
      const timeoutId = timers.setTimeout(() => {
        if (cancelled) return;
        void mutationClient
          .mutate(closeEndedOpenSessionsMutation, {})
          .finally(() => {
            if (!cancelled) runningRef.current = false;
          });
      }, 0);
      return () => {
        cancelled = true;
        timers.clearTimeout(timeoutId);
        runningRef.current = false;
      };
    }
  );

  return null;
}
