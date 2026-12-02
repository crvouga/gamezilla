import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useClientRequestAuth } from '@libs/auth-client-ts/use-client-request-auth';
import { useAccountIdRead } from '@libs/auth-client-ts/use-current-account-id';
import { useDeviceId } from '@libs/auth-client-ts/use-device-id';
import { clientAuthHeaders } from '@libs/auth-shared-ts/client-request-auth';
import type { LiveHeartbeat } from '@libs/observatory-shared-ts/live-session';
import {
  LIVE_FRAME_INTERVAL_MS,
  LIVE_HEARTBEAT_MS,
} from '@libs/observatory-shared-ts/live-session';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useThemeHost } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, onCleanup, untrack } from 'solid-js';
import { createLiveReport } from './live-report-client';
import { useLiveActivity } from './use-live-activity';

function useWatchedHere(): () => boolean | null {
  const account = useAccountIdRead();
  const deviceId = useDeviceId();
  const clock = useClock();
  const { rows, isLoading } = createQuery(
    () => sql<{
      watched_until: string | null;
    }>`SELECT watched_until FROM population_live_watches
      WHERE account_id = ${account.value() ?? ''} AND device_id = ${deviceId()} AND deleted_at IS NULL`
  );
  return () => {
    if (!account.isHydrated() || deviceId().length === 0 || isLoading())
      return null;
    const until = rows()[0]?.watched_until;
    return until != null && new Date(until).getTime() > clock.now();
  };
}

function useLiveReportClient() {
  const config = useConfigService();
  const auth = useClientRequestAuth();
  const http = useHttpClient();
  const host = useThemeHost();
  return createLiveReport({
    root: () => untrack(host),
    baseUrl: config.getApiUrl(),
    fetch: http.fetch,
    headers: () => untrack(() => clientAuthHeaders(auth)),
    secrets: () => untrack(() => [auth.sessionToken ?? '']),
  });
}

function useLiveSessionReport(): void {
  const report = useLiveReportClient();
  const activity = useLiveActivity();
  const watchedHere = useWatchedHere();
  const timers = useTimers();
  const clock = useClock();
  const [watched, setWatched] = createSignal(false);
  // The next beat falls due as state, so the schedule never calls back into
  // the function that scheduled it; a fresh object per beat always notifies.
  const [due, setDue] = createSignal<{ readonly doing: LiveHeartbeat } | null>(
    null
  );
  let beat: unknown;
  let generation = 0;
  const heartbeat = async (doing: LiveHeartbeat) => {
    timers.clearTimeout(beat);
    generation += 1;
    const mine = generation;
    const answer = await report.heartbeat(doing);
    if (mine !== generation) return;
    if (answer !== null) setWatched(answer.watched);
    beat = timers.setTimeout(() => setDue({ doing }), LIVE_HEARTBEAT_MS);
  };
  createEffect(activity, (doing) => {
    if (doing !== null) void heartbeat(doing);
  });
  createEffect(due, (next) => {
    if (next !== null) void heartbeat(next.doing);
  });
  createEffect(watchedHere, (here) => {
    if (here === true) setWatched(true);
  });
  createEffect(watched, (on) => {
    if (!on) return;
    const id = timers.setInterval(() => {
      void report.frame(clock.now()).then((kept) => {
        if (kept === false && watchedHere() === false) setWatched(false);
      });
    }, LIVE_FRAME_INTERVAL_MS);
    void report.frame(clock.now());
    return () => timers.clearInterval(id);
  });
  const leave = () => report.end();
  // `leave` is fire-and-forget: a failed end is already reported as `false`.
  globalThis.addEventListener?.('pagehide', leave);
  onCleanup(() => {
    generation += 1;
    timers.clearTimeout(beat);
    globalThis.removeEventListener?.('pagehide', leave);
    void leave();
  });
}

/** Mounted for every app: a person's, or a Synthetic User's. */
export function LiveSessionReporter(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  useLiveSessionReport();
  return props.children;
}
