import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { ClientPubSubArgs } from '@libs/app-env-client-ts/create-client-pubsub';
import { withNetworkState } from '@libs/app-root-shared-ts/app-sync-lifecycle';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { requestHref } from '@pkgs/http-client-shared-ts/origin-href';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createOfflineAuthClient } from './offline-auth-client';
import { createOfflineAudioPlayback } from './offline-network-audio';
import {
  createOfflineNetworkController,
  type OfflineNetworkController,
} from './offline-network-controller';
import { createOfflineHttp, offlineNetworkError } from './offline-network-http';
import {
  createOfflinePubSub,
  createOfflineRoomTransport,
} from './offline-network-realtime';
import {
  createOfflineNetworkState,
  createOfflineOriginAvailability,
} from './offline-network-state';
import {
  originAvailabilityFor,
  setOriginAvailability,
} from './origin-availability-for-env';

const CALLBACK_CONNECT_WAIT_MS = 15_000;

export type OfflineClientEnv = {
  readonly env: ClientEnv;
  readonly offline: OfflineNetworkController;
};

export function createOfflineClientEnv(
  source: ClientEnv,
  controller?: OfflineNetworkController
): OfflineClientEnv {
  const offline =
    controller ??
    createOfflineNetworkController(
      source.kv,
      createLogger({ name: 'offline-network', now: source.clock.now })
    );
  let auth: AuthClientPort | null = null;
  let events: ClientEnv['events'] | null = null;
  const availability = originAvailabilityFor(source);
  const server = createOfflineHttp(
    offline,
    createDeadlineFetch({
      fetch: source.server,
      timers: source.timers,
      onTimeout: (input) => {
        if (availability.matchesOrigin(requestHref(input)))
          availability.noteNetworkFailure();
      },
    })
  );
  const network = createOfflineNetworkState(offline, source.network);
  const lifecycle = withNetworkState(source.lifecycle, network);
  const env: ClientEnv = {
    ...source,
    server,
    get events() {
      return (events ??= createOfflinePubSub(offline, () => source.events));
    },
    createPubSub: (args) => configuredOfflinePubSub(source, offline, args),
    room: (args) =>
      createOfflineRoomTransport(offline, () => source.room(args)),
    network,
    lifecycle,
    audio: createOfflineAudioPlayback(offline, source.audio),
    createAuthClient: () =>
      (auth ??= createOfflineAuthClient(
        offline,
        source.createAuthClient(server),
        () => originAvailabilityFor(source).getSnapshot().phase === 'available',
        () => waitForServer(source)
      )),
    openExternalUrl: async (url) => {
      if (offline.isOffline()) throw offlineNetworkError();
      await source.openExternalUrl(url);
    },
  };
  setOriginAvailability(
    env,
    createOfflineOriginAvailability(offline, originAvailabilityFor(source))
  );
  return { env, offline };
}

function configuredOfflinePubSub(
  source: ClientEnv,
  offline: OfflineNetworkController,
  args: ClientPubSubArgs
) {
  const open = () => source.createPubSub(args);
  if (offline.isOffline()) {
    return args.url.length === 0 ? null : createOfflinePubSub(offline, open);
  }
  const initial = open();
  return initial === null ? null : createOfflinePubSub(offline, open, initial);
}

async function waitForServer(source: ClientEnv): Promise<void> {
  const abort = new AbortController();
  const timer = source.timers.setTimeout(
    () => abort.abort(),
    CALLBACK_CONNECT_WAIT_MS
  );
  try {
    await originAvailabilityFor(source).waitUntilAvailable(abort.signal);
  } finally {
    source.timers.clearTimeout(timer);
  }
}
