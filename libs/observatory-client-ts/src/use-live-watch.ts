import { LIVE_WATCH_LEASE_MS } from '@libs/observatory-shared-ts/live-session';
import { liveSession } from '@libs/observatory-shared-ts/live-session-query';
import { watchLiveSession } from '@libs/observatory-shared-ts/observatory-operations';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  createQuery,
  useMutationOutcome,
} from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import type { LiveWatchState } from './live-watch-screen-view';
import { liveWatchState, type WatchAttempt } from './live-watch-state';
import { observedRead } from './observed-read';

export const KEEP_WATCHING_MS = LIVE_WATCH_LEASE_MS / 3;

export type LiveWatch = {
  readonly state: Accessor<LiveWatchState>;
  readonly retry: () => void;
};

function useWatchRequests(sessionId: Accessor<string>) {
  const { mutate } = useMutationClient();
  const [last, setLast] = createSignal<MutateResult | null>(null);
  const outcome = useMutationOutcome(watchLiveSession, () => {
    const result = last();
    return result?.ok === true ? { mutationId: result.mutationId } : {};
  });
  const attempt = createMemo<WatchAttempt>(() => {
    const result = last();
    if (result === null) return 'none';
    if (!result.ok) return 'refused';
    const phase = outcome()?.phase;
    return phase === 'rejected' || phase === 'unresolved'
      ? 'refused'
      : 'working';
  });
  const renew = async (): Promise<void> => {
    setLast(await mutate(watchLiveSession, { sessionId: sessionId() }));
  };
  return { attempt, renew };
}

export function useLiveWatch(sessionId: Accessor<string>): LiveWatch {
  const engine = useSyncEngine();
  const timers = useTimers();
  const session = createQuery(liveSession, () => ({ sessionId: sessionId() }));
  const requests = useWatchRequests(sessionId);
  let lastUsername: string | null = null;
  const state = createMemo<LiveWatchState>(() => {
    const next = liveWatchState({
      read: observedRead(session()),
      attempt: requests.attempt(),
      lastUsername,
    });
    if (next.kind === 'watching') lastUsername = next.entry.username;
    return next;
  });
  createEffect(sessionId, () => void requests.renew());
  createEffect(
    () => state().kind === 'watching',
    (watching) => {
      if (!watching) return;
      const id = timers.setInterval(
        () => void requests.renew(),
        KEEP_WATCHING_MS
      );
      return () => timers.clearInterval(id);
    }
  );
  return {
    state,
    retry: () => {
      void requests.renew();
      void engine.refreshQueries();
    },
  };
}
