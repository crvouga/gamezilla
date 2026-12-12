// @io-wall-ok random network platform timers

import type {
  AnimationFramePort,
  ClientEnv,
  CreateRoomTransport,
  GeolocationPort,
} from '@libs/app-env-client-ts/client-env';
import { createNoopDevMenuPort } from '@libs/app-env-client-ts/client-env';
import {
  type ClientPubSubArgs,
  pubsubSocketUrl,
} from '@libs/app-env-client-ts/create-client-pubsub';
import {
  OPFS_WIPE_CHANNEL,
  openMainSqlClient,
} from '@libs/app-env-client-ts/open-main-sql-client';
import { getServerBaseUrl } from '@libs/app-root-shared-ts/api-url';
import {
  createAppBearerTokenStore,
  createSecureStoreAuthClientStorage,
} from '@libs/app-root-shared-ts/auth-client-storage';
import { getMainSqliteDbName } from '@libs/app-root-shared-ts/main-sqlite-db-name';
import { openAppAt } from '@libs/app-root-shared-ts/reload-app';
import { wallWebSyncLeasePort } from '@libs/app-root-shared-ts/sync-owner-lock';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import { oauthClientCallbackUrl } from '@pkgs/auth-inhouse-shared-ts/oauth-client-callback-url';
import { clearWebClientPersistentState } from '@pkgs/browser-client-ts/clear-web-client-state';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import {
  wallWebAppLifecycle,
  wallWebClipboard,
  wallWebHaptics,
  wallWebNetworkStatePort,
} from '@pkgs/device-client-ts/wall-web-device';
import { createHealthOriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import { createOriginAwareFetch } from '@pkgs/http-client-shared-ts/origin-aware-fetch';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { KvImplWeb } from '@pkgs/kv-web-client-ts/impl-kv-web';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createBrowserObjectStore } from '@pkgs/object-store-opfs-client-ts/wall-browser-fs';
import { measureApiRequests } from '@pkgs/observability-root-client-ts/experience-requests';
import { createInMemoryPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { createWebSocketPubSub } from '@pkgs/pubsub-websocket-shared-ts/create-websocket-pubsub';
import { platformSocket } from '@pkgs/pubsub-websocket-shared-ts/socket';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createWebSecureStorage } from '@pkgs/secure-storage-web-client-ts/impl-web';
import type { AudioPlaybackPort } from '@pkgs/sounds-shared-ts/ports';
import {
  createWebAudioPlaybackPort,
  type WebAudioPlaybackOptions,
} from '@pkgs/sounds-shared-ts/web-audio-playback-port';
import { runWebOpfsRecoveryAndReload } from '@pkgs/sql-client-sqlite-web-client-ts/recover-in-process';
import { createWebSqlClient } from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import { assembleClientEnv } from './assemble-client-env';
import { createTimerAnimationFramePort } from './in-memory-client-ports';
import type { OfflineNetworkController } from './offline-network-controller';
import { offlineNetworkError } from './offline-network-http';
import { webDevicePorts } from './test-device-ports';
import {
  createWallOpenAuthSession,
  type OpenAuthSession,
} from './wall-open-auth-session';
import { wallSessionIdentity } from './wall-session-identity';
import { createWallTracedHttp, wallCreateId } from './wall-startup';

export {
  createWallOfflineHttp,
  refreshStartupModulesOnWall,
  wallCreateId,
  warmLocalDatabase,
  watchStartupStallOnWall,
} from './wall-startup';

const OBJECT_STORE_BASE_DIR = 'object-store';

function pageHasBeenActivated(): boolean {
  const activation: unknown = Reflect.get(navigator, 'userActivation');
  if (typeof activation !== 'object' || activation === null) return true;
  return Reflect.get(activation, 'hasBeenActive') !== false;
}

function wallWebAudioPort(
  fetch: WebAudioPlaybackOptions['fetch']
): AudioPlaybackPort {
  return {
    ...createWebAudioPlaybackPort({ fetch, now: wallClock.now }),
    canPlayCues: pageHasBeenActivated,
  };
}

function mintWallSeed(): bigint {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let n = 0n;
  for (const b of bytes) {
    n = (n << 8n) | BigInt(b);
  }
  return n === 0n ? 1n : n;
}

function apiHealthUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/+$/, '')}/api/health`;
}

function readBrowserOrigin(): string | undefined {
  const loc: unknown = globalThis.location;
  if (typeof loc !== 'object' || loc === null || !('origin' in loc)) {
    return undefined;
  }
  const { origin } = loc;
  if (typeof origin !== 'string') return undefined;
  const trimmed = origin.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function wallWebAnimationFramePort(): AnimationFramePort {
  const fallback = createTimerAnimationFramePort(wallClock, wallTimers);
  return {
    request: (callback) => {
      if (typeof globalThis.requestAnimationFrame === 'function') {
        return globalThis.requestAnimationFrame(callback);
      }
      return fallback.request(callback);
    },
    cancel: (handle) => {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(handle);
      }
      fallback.cancel(handle);
    },
  };
}

function wallWebGeolocationPort(): GeolocationPort | undefined {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return undefined;
  }
  const geo = navigator.geolocation;
  return {
    getCurrentPosition: () =>
      new Promise((resolve, reject) => {
        geo.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            }),
          (err) => reject(new Error(err.message))
        );
      }),
  };
}

export type PlatformPorts = Pick<
  ClientEnv,
  | 'network'
  | 'lifecycle'
  | 'haptics'
  | 'secureStorage'
  | 'openExternalUrl'
  | 'shareLink'
  | 'hostedBillingAvailable'
  | 'storeBilling'
> & {
  readonly openAuthSession: OpenAuthSession;
  readonly callbackUrl: string;
  readonly createSqlClient?: (
    dbName: string
  ) => Awaited<ReturnType<ClientEnv['openSqlClient']>>;
};

export type WallClientEnvArgs = {
  readonly platform?: PlatformPorts;
  readonly serverUrl?: string | undefined;
  readonly offline: OfflineNetworkController;
  readonly http: HttpClient;
  readonly objectStore?: ClientEnv['objectStore'];
  readonly room: CreateRoomTransport;
};

function measuredApiFetch(args: WallClientEnvArgs, serverUrl: string) {
  return measureApiRequests(createWallTracedHttp(args.http).fetch, {
    apiOrigin: new URL(serverUrl).origin,
    online: () => !args.offline.isOffline() && navigator.onLine,
  });
}

function createWallPubSub(
  options: ClientPubSubArgs,
  serverUrl: string
): PubSub | null {
  if (options.url.length === 0) return null;
  return createWebSocketPubSub({
    ...options,
    url: pubsubSocketUrl(options.url, serverUrl),
    openSocket: platformSocket(WebSocket),
  });
}

function wallOpenAuthSession(args: WallClientEnvArgs) {
  return (authorizationUrl: string, callbackUrl: string) => {
    if (args.offline.isOffline()) return Promise.reject(offlineNetworkError());
    const open = args.platform?.openAuthSession ?? createWallOpenAuthSession();
    return open(authorizationUrl, callbackUrl);
  };
}

function wallOpenExternalUrl(url: string): Promise<void> {
  window.location.assign(url);
  return Promise.resolve();
}

function wallPlatformSurface(args: WallClientEnvArgs) {
  const platform = args.platform;
  return {
    ...(platform?.shareLink && { shareLink: platform.shareLink }),
    ...(platform?.storeBilling && { storeBilling: platform.storeBilling }),
    hostedBillingAvailable: platform?.hostedBillingAvailable ?? true,
    secureStorage:
      platform?.secureStorage ??
      createSecureStorageStore(createWebSecureStorage()),
    network: platform?.network ?? wallWebNetworkStatePort(),
    lifecycle: platform?.lifecycle ?? wallWebAppLifecycle(),
    haptics: platform?.haptics ?? wallWebHaptics(),
    openExternalUrl: platform?.openExternalUrl ?? wallOpenExternalUrl,
  };
}

function openWallSqlClient(
  platform: PlatformPorts | undefined,
  userId: string | undefined
) {
  const createSqlClient = platform?.createSqlClient;
  return openMainSqlClient(
    userId ?? 'pending',
    wallTimers,
    createLogger({ name: 'sqlite-web', now: wallClock.now }),
    createSqlClient !== undefined
      ? (dbName) => createSqlClient(dbName)
      : platform === undefined
        ? undefined
        : (dbName, opts) =>
            createWebSqlClient(dbName, { ...opts, forceLeaderElection: true })
  );
}

function wallAuthClientFactory(
  args: WallClientEnvArgs,
  serverUrl: string,
  secureStorage: ClientEnv['secureStorage']
): ClientEnv['createAuthClient'] {
  const openAuthSession = wallOpenAuthSession(args);
  const callbackUrl =
    args.platform?.callbackUrl ??
    oauthClientCallbackUrl(
      readBrowserOrigin(),
      PRODUCT.external.deepLinkScheme
    );
  return (http) =>
    createInhouseAuthClient({
      baseURL: serverUrl,
      clock: wallClock,
      timers: wallTimers,
      fetch: http,
      bearerStore: createAppBearerTokenStore(
        createSecureStoreAuthClientStorage(secureStorage)
      ),
      openAuthSession,
      callbackUrl,
    });
}

async function resetWallLocalStorage(returnTo?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    await clearWebClientPersistentState();
  }
  await runWebOpfsRecoveryAndReload({
    timers: wallTimers,
    logger: createLogger({ name: 'local-storage-reset', now: wallClock.now }),
    wipeChannel: OPFS_WIPE_CHANNEL,
    ...(returnTo === undefined ? {} : { returnTo }),
  });
}

export function wallClientEnv(args: WallClientEnvArgs): ClientEnv {
  const serverUrl = args.serverUrl ?? getServerBaseUrl();
  const innerFetch = measuredApiFetch(args, serverUrl);
  const availability = createHealthOriginAvailability({
    healthUrl: apiHealthUrl(serverUrl),
    fetch: innerFetch,
    timers: wallTimers,
    clock: wallClock,
  });
  const server = createOriginAwareFetch({ fetch: innerFetch, availability });
  const platform = wallPlatformSurface(args);
  const pubsubLogger = createLogger({ name: 'pubsub', now: wallClock.now });
  const kv = new KvImplWeb();
  const geolocation = wallWebGeolocationPort();
  return assembleClientEnv({
    ...platform,
    ...webDevicePorts(
      wallWebAudioPort(innerFetch),
      kv,
      wallWebClipboard(),
      platform.haptics
    ),
    clock: wallClock,
    timers: wallTimers,
    frame: wallWebAnimationFramePort(),
    createId: wallCreateId,
    random: () => Math.random(),
    seed: mintWallSeed(),
    server,
    events: createInMemoryPubSub({ logger: pubsubLogger }),
    createPubSub: (options) => createWallPubSub(options, serverUrl),
    openSqlClient: (openArgs) =>
      openWallSqlClient(args.platform, openArgs?.userId),
    syncLease: wallWebSyncLeasePort(),
    sessionIdentity: wallSessionIdentity(args.platform?.secureStorage),
    kv,
    room: args.room,
    devMenu: createNoopDevMenuPort(),
    objectStore:
      args.objectStore ??
      createBrowserObjectStore({ baseDir: OBJECT_STORE_BASE_DIR }),
    serverUrl,
    origin: () => readBrowserOrigin() ?? serverUrl,
    hardReload: openAppAt,
    resetLocalStorage: resetWallLocalStorage,
    ...(geolocation === undefined ? {} : { geolocation }),
    createAuthClient: wallAuthClientFactory(
      args,
      serverUrl,
      platform.secureStorage
    ),
    originAvailability: availability,
    resolveDatabaseName: ({ userId }) => getMainSqliteDbName(userId),
  });
}
