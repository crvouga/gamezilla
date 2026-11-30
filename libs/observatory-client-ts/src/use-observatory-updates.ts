import { useClientConfig } from '@libs/app-config-client-ts/use-client-config';
import { useClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useClientRequestAuth } from '@libs/auth-client-ts/use-client-request-auth';
import {
  LIVE_PRESENCE_CHANGED,
  liveNotice,
  OBSERVATORY_TOPIC,
} from '@libs/observatory-shared-ts/live-session';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createEffect } from 'solid-js';

export type UpdateFilter = (notice: {
  type: string;
  sessionId: string | null;
}) => boolean;

export const PRESENCE_CHANGES: UpdateFilter = (notice) =>
  notice.type === LIVE_PRESENCE_CHANGED;

export function useObservatoryUpdates(
  refresh: () => unknown,
  accept: UpdateFilter,
  delayMs = 1000
): void {
  const env = useClientEnv();
  const config = useClientConfig();
  const auth = useClientRequestAuth();
  createEffect(
    () => config.config().pubsub_url,
    (url) => {
      if (!url) return;
      const pubsub = env.createPubSub({
        url,
        timers: env.timers,
        random: env.random,
        logger: createLogger({ name: 'user-observatory', now: env.clock.now }),
        credentials: async () => ({
          anonId: auth.deviceId ?? '',
          ...(auth.sessionToken ? { token: auth.sessionToken } : {}),
        }),
      });
      if (pubsub === null) return;
      let timer: unknown;
      const invalidate = () => {
        if (timer !== undefined) return;
        timer = env.timers.setTimeout(() => {
          timer = undefined;
          void refresh();
        }, delayMs);
      };
      const unsubscribe = pubsub.subscribe(OBSERVATORY_TOPIC, (data) => {
        const notice = liveNotice(data);
        if (notice === null || accept(notice)) invalidate();
      });
      const status = pubsub.onStatus((value) => {
        if (value === 'connected') invalidate();
      });
      return () => {
        env.timers.clearTimeout(timer);
        unsubscribe();
        status();
        pubsub.close();
      };
    }
  );
}

export function useRefreshWithoutUpdates(
  refresh: () => unknown,
  everyMs: number,
  active: () => boolean = () => true
): void {
  const env = useClientEnv();
  const config = useClientConfig();
  createEffect(
    () => !config.config().pubsub_url && active(),
    (polling) => {
      if (!polling) return;
      const id = env.timers.setInterval(() => void refresh(), everyMs);
      return () => env.timers.clearInterval(id);
    }
  );
}
