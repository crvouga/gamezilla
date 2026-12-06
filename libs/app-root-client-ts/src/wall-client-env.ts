import {
  type ClientPubSubArgs,
  pubsubSocketUrl,
} from '@libs/app-env-client-ts/create-client-pubsub';
import { openMainSqlClient } from '@libs/app-env-client-ts/open-main-sql-client';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { canSubscribeToTopic } from '@libs/sub-shared-ts/sync';

// @io-wall-ok random network platform

import type {
  ClientEnv,
  CreateRoomTransport,
} from '@libs/app-env-client-ts/client-env';
import { createNoopDevMenuPort } from '@libs/app-env-client-ts/client-env';
import { getServerBaseUrl } from '@libs/app-root-shared-ts/api-url';
import {
  createAppBearerTokenStore,
  createSecureStoreAuthClientStorage,
} from '@libs/app-root-shared-ts/auth-client-storage';
import { getMainSqliteDbName } from '@libs/app-root-shared-ts/main-sqlite-db-name';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import { oauthClientCallbackUrl } from '@pkgs/auth-inhouse-shared-ts/oauth-client-callback-url';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import {
  wallWebAppLifecycle,
  wallWebClipboard,
  wallWebHaptics,
  wallWebNetworkStatePort,
} from '@pkgs/device-client-ts/wall-web-device';
import { createPolicedHaptics } from '@pkgs/device-shared-ts/haptic-policy';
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
import { createWebAudioPlaybackPort } from '@pkgs/sounds-shared-ts/web-audio-playback-port';
import {
  createWebSqlClient,
  warmWebSqlClient,
} from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import { SQLITE_SNAPSHOT_WORKER_URL } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import {
  pendingInteractionRequestTraceparent,
  runInInteractionRequestContext,
} from '@pkgs/sync-engine-shared-ts/interaction-correlation';
import type { OfflineNetworkController } from './offline-network-controller';
import { createOfflineHttp, offlineNetworkError } from './offline-network-http';
import { setOriginAvailability } from './origin-availability-for-env';
import { refreshStartupModules } from './refresh-startup-modules';
import { wallStartupProgress } from './startup-progress';
import { type StartupStallWatch, watchStartupStall } from './startup-stall';
import { webDevicePorts } from './test-device-ports';
import {
  createWallOpenAuthSession,
  type OpenAuthSession,
} from './wall-open-auth-session';

const OBJECT_STORE_BASE_DIR = 'object-store';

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

export function watchStartupStallOnWall(
  watch: Omit<StartupStallWatch, 'timers' | 'progress'>
): void {
  watchStartupStall({
    ...watch,
    timers: wallTimers,
    progress: wallStartupProgress,
  });
}

export function refreshStartupModulesOnWall(document: Document): Promise<void> {
  return refreshStartupModules({
    document,
    timers: wallTimers,
    fetch: (url, init) => globalThis.fetch(url, init),
  });
}

export const wallCreateId = (): string => crypto.randomUUID();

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
  readonly snapshotSql?: boolean;
};

export type WallClientEnvArgs = {
  readonly platform?: PlatformPorts;
  readonly serverUrl?: string | undefined;
  readonly offline: OfflineNetworkController;
  readonly http: HttpClient;
  readonly objectStore?: ClientEnv['objectStore'];
  readonly room: CreateRoomTransport;
};

function wallFetch(
  http: HttpClient,
  input: RequestInfo | URL,
  init?: RequestInit
) {
  const traceparent = pendingInteractionRequestTraceparent();
  if (traceparent === undefined) return http.fetch(input, init);
  const headers = new Headers(
    input instanceof Request ? input.headers : undefined
  );
  for (const [key, value] of new Headers(init?.headers)) {
    headers.set(key, value);
  }
  if (!headers.has('traceparent')) headers.set('traceparent', traceparent);
  const run = () => http.fetch(input, { ...init, headers });
  return runInInteractionRequestContext(traceparent, run);
}

export function createWallOfflineHttp(
  offline: OfflineNetworkController,
  http: HttpClient
): HttpClient {
  return {
    fetch: createOfflineHttp(offline, (input, init) =>
      wallFetch(http, input, init)
    ),
  };
}

export function warmLocalDatabase(options?: {
  readonly snapshot?: boolean;
}): void {
  warmWebSqlClient(options?.snapshot === true);
}

function measuredApiFetch(args: WallClientEnvArgs, serverUrl: string) {
  return measureApiRequests(
    createWallOfflineHttp(args.offline, args.http).fetch,
    {
      apiOrigin: new URL(serverUrl).origin,
      online: () => !args.offline.isOffline() && navigator.onLine,
    }
  );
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

function wallAuthClientFactory(
  args: WallClientEnvArgs,
  serverUrl: string,
  secureStorage: ClientEnv['secureStorage']
): ClientEnv['createAuthClient'] {
  return (http) =>
    createInhouseAuthClient({
      baseURL: serverUrl,
      clock: wallClock,
      timers: wallTimers,
      fetch: http,
      bearerStore: createAppBearerTokenStore(
        createSecureStoreAuthClientStorage(secureStorage)
      ),
      openAuthSession: wallOpenAuthSession(args),
      callbackUrl:
        args.platform?.callbackUrl ??
        oauthClientCallbackUrl(
          readBrowserOrigin(),
          PRODUCT.external.deepLinkScheme
        ),
    });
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
    haptics: createPolicedHaptics(
      platform?.haptics ?? wallWebHaptics(),
      wallClock
    ),
    openExternalUrl: platform?.openExternalUrl ?? wallOpenExternalUrl,
  };
}

function wallSqliteWorkerUrl(
  platform: PlatformPorts | undefined
): string | undefined {
  if (platform?.snapshotSql === true) return SQLITE_SNAPSHOT_WORKER_URL;
  return undefined;
}

function openWallSqlClient(
  platform: PlatformPorts | undefined,
  userId: string | undefined
) {
  const sqliteWorkerUrl = wallSqliteWorkerUrl(platform);
  return openMainSqlClient(
    userId ?? 'pending',
    wallTimers,
    createLogger({ name: 'sqlite-web', now: wallClock.now }),
    platform === undefined
      ? undefined
      : (dbName, opts) =>
          createWebSqlClient(dbName, {
            ...opts,
            forceLeaderElection: true,
            ...(sqliteWorkerUrl === undefined ? {} : { sqliteWorkerUrl }),
          })
  );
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
  const env: ClientEnv = {
    ...webDevicePorts(
      createWebAudioPlaybackPort({ fetch: innerFetch, now: wallClock.now }),
      kv,
      wallWebClipboard()
    ),
    ...platform,
    clock: wallClock,
    timers: wallTimers,
    createId: wallCreateId,
    random: () => Math.random(),
    seed: mintWallSeed(),
    server,
    events: createInMemoryPubSub({ logger: pubsubLogger }),
    createPubSub: (options) => createWallPubSub(options, serverUrl),
    canSubscribe: canSubscribeToTopic,
    openSqlClient: (openArgs) =>
      openWallSqlClient(args.platform, openArgs?.userId),
    kv,
    room: args.room,
    devMenu: createNoopDevMenuPort(),
    objectStore:
      args.objectStore ??
      createBrowserObjectStore({ baseDir: OBJECT_STORE_BASE_DIR }),
    serverUrl,
    createAuthClient: wallAuthClientFactory(
      args,
      serverUrl,
      platform.secureStorage
    ),
    resolveDatabaseName: ({ userId }) => getMainSqliteDbName(userId),
    mutationSuccessHoldMs: 900,
    moderation: shippedModerationRules(),
  };
  setOriginAvailability(env, availability);
  return env;
}
