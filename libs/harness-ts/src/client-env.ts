// @io-wall-ok storage dynamic
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { assembleClientEnv } from '@libs/app-root-client-ts/assemble-client-env';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import {
  createAppBearerTokenStore,
  createSecureStoreAuthClientStorage,
} from '@libs/app-root-shared-ts/auth-client-storage';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import {
  setPendingSignupUsername,
  sharePendingSignupUsername,
} from '@libs/auth-shared-ts/pending-signup-username';
import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  createInMemoryNetworkStatePort,
  networkStateNone,
  networkStateWifi,
} from '@pkgs/device-shared-ts/network-state';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { KvImplWebNamespaced } from '@pkgs/kv-web-client-ts/impl-kv-web-namespaced';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { createInMemoryBus } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { createInMemoryPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createNamespacedWebSecureStorage } from '@pkgs/secure-storage-web-client-ts/impl-web';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { createSessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';
import type { HarnessAccountReadyDelays } from './account-ready-delay';
import { accountReadyDelayFetch } from './account-ready-delay';
import type { HarnessAppBuilds } from './app-build';
import { appBuildFetch } from './app-build';
import type { HarnessBillingProviders } from './billing';
import type { HarnessBrowser } from './browser';
import { createHarnessBrowser } from './browser';
import { clearProductHarnessClientDurable } from './client-durable';
import { harnessClientServerFetch } from './client-server-fetch';
import { harnessClientSql } from './client-sql';
import type { HarnessComposition, HarnessRoomNode } from './composition';
import { harnessFramePort } from './harness-frame-port';
import type { HarnessIdps } from './idp';
import { harnessBrowserFetch } from './idp';
import type { HarnessLoadBalancer } from './load-balancer';
import type { HarnessNet } from './net';
import { partitionAwarePubSub } from './partition-aware-pubsub';
import { partitionAwareRoomTransport } from './partition-aware-room-transport';
import {
  HARNESS_PRIMARY_SERVER_ID,
  HARNESS_ROOM_HOST_ID,
} from './server-nodes';
import type { HarnessSql } from './sql-types';
import type { HarnessSyntheticUserDevices } from './synthetic-user-devices';
import type { HarnessTeamRules } from './team-rules';

export type HarnessClientEnvDeps = {
  readonly session: Session;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly net: HarnessNet;
  readonly serverIds?: () => readonly string[];
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly roomNode: HarnessRoomNode;
  readonly composition: HarnessComposition;
  readonly loadBalancer: HarnessLoadBalancer;
  readonly idps: HarnessIdps;
  readonly billing: HarnessBillingProviders | null;
  readonly teamRules: HarnessTeamRules;
  readonly appBuilds: HarnessAppBuilds;
  readonly accountReadyDelays: HarnessAccountReadyDelays;
  readonly syntheticUserDevices: HarnessSyntheticUserDevices;
  readonly unusableDeviceData: ReadonlySet<string>;
};

function hasWebLocalStorage(): boolean {
  return typeof globalThis.localStorage !== 'undefined';
}

function clientKv(ns: string): ClientEnv['kv'] {
  return hasWebLocalStorage()
    ? new KvImplWebNamespaced(ns)
    : new KvImplInMemory();
}

function clientSecureStorage(ns: string): ClientEnv['secureStorage'] {
  return createSecureStorageStore(
    hasWebLocalStorage()
      ? createNamespacedWebSecureStorage(ns)
      : createInMemorySecureStorage()
  );
}

function clientSessionIdentity(storage: ClientEnv['secureStorage']) {
  return createSessionIdentityPort({
    storage: {
      read: (key) => storage.storage.getItem(key),
      write: (key, value) => storage.write(key, value),
    },
  });
}

function clientServerFetch(deps: HarnessClientEnvDeps, id: string) {
  return accountReadyDelayFetch({
    delays: deps.accountReadyDelays,
    clientId: id,
    timers: deps.timers,
    inner: appBuildFetch(deps.appBuilds, id, deps.loadBalancer.fetchFrom(id)),
  });
}

function activeServerIds(
  deps: Pick<HarnessClientEnvDeps, 'serverIds'>
): readonly string[] {
  const ids = deps.serverIds?.() ?? [];
  return ids.length > 0 ? ids : [HARNESS_PRIMARY_SERVER_ID];
}

function hasReachableServer(
  deps: Pick<HarnessClientEnvDeps, 'net' | 'serverIds'>,
  from: string
): boolean {
  return activeServerIds(deps).some((serverId) =>
    deps.net.isReachable(from, serverId)
  );
}

function isDeviceOnline(
  deps: Pick<HarnessClientEnvDeps, 'net' | 'serverIds'>,
  id: string
): boolean {
  if (deps.net.isCrashed(id)) return false;
  return activeServerIds(deps).some(
    (serverId) => !deps.net.isPartitioned(id, serverId)
  );
}

function clientEvents(deps: HarnessClientEnvDeps, id: string) {
  const pubsubLogger = createLogger({
    name: `harness-${id}:pubsub`,
    now: () => deps.session.ports.clock.now(),
  });
  const openEvents = (): ReturnType<typeof createInMemoryPubSub> =>
    partitionAwarePubSub({
      inner: createInMemoryPubSub({
        bus: deps.pubSubBus,
        logger: pubsubLogger,
      }),
      reachable: () =>
        hasReachableServer(deps, id) &&
        hasReachableServer(deps, `${id}:events`),
      subscribeReachability: deps.net.subscribe,
      timers: deps.timers,
    });
  let liveEvents: ReturnType<typeof createInMemoryPubSub> = openEvents();
  const recreate = (): ReturnType<typeof createInMemoryPubSub> => {
    liveEvents.close();
    liveEvents = openEvents();
    return liveEvents;
  };
  return { current: () => liveEvents, recreate };
}

function clientSqlOpener(
  deps: HarnessClientEnvDeps,
  id: string,
  handles: Map<string, HarnessSql>,
  storage: ClientEnv['secureStorage']
): ClientEnv['openSqlClient'] {
  return harnessClientSql({
    id,
    handles,
    clock: deps.session.ports.clock,
    seed: deps.seed,
    storage,
    unusable: () => deps.unusableDeviceData.has(id),
  });
}

function clientNetwork(deps: HarnessClientEnvDeps, id: string) {
  const rawServer = clientServerFetch(deps, id);
  const server = harnessClientServerFetch({
    serverUrl: HARNESS_SERVER_URL,
    fetch: rawServer,
    clock: deps.session.ports.clock,
    timers: deps.timers,
  });
  const browserFetch = harnessBrowserFetch({
    idps: deps.idps,
    billing: deps.billing,
    net: deps.net,
    from: id,
    server: rawServer,
  });
  return { server, browserFetch };
}

function clientRoomTransport(
  deps: HarnessClientEnvDeps,
  id: string
): ClientEnv['room'] {
  return (roomArgs) =>
    partitionAwareRoomTransport({
      open: () => deps.roomNode.createTransport(roomArgs),
      reachable: () =>
        hasReachableServer(deps, id) &&
        deps.net.isReachable(id, HARNESS_ROOM_HOST_ID),
      subscribeReachability: deps.net.subscribe,
      timers: deps.timers,
    });
}

function createPartitionAwareDeviceSignals(args: {
  readonly session: Session;
  readonly net: HarnessNet;
  readonly serverIds?: () => readonly string[];
  readonly id: string;
}) {
  const isOnline = () => isDeviceOnline(args, args.id);
  const initialOnline = isOnline();
  const network = createInMemoryNetworkStatePort(
    initialOnline ? networkStateWifi() : networkStateNone()
  );
  const lifecycleControl = createControllableLifecycle({
    foreground: true,
    online: initialOnline,
  });
  let lastOnline = initialOnline;
  const unsub = args.net.subscribe(() => {
    const nextOnline = isOnline();
    if (nextOnline === lastOnline) return;
    lastOnline = nextOnline;
    network.emit(nextOnline ? networkStateWifi() : networkStateNone());
    lifecycleControl.setOnline(nextOnline);
  });
  args.session.onDispose(() => {
    unsub();
  });
  return {
    network,
    lifecycle: lifecycleControl.lifecycle,
    setForeground: lifecycleControl.setForeground,
  };
}

function harnessAuthClientFactory(args: {
  readonly clock: ClientEnv['clock'];
  readonly timers: ClientEnv['timers'];
  readonly secureStorage: ClientEnv['secureStorage'];
  readonly openAuthSession: HarnessBrowser['openAuthSession'];
}): {
  readonly createAuthClient: ClientEnv['createAuthClient'];
  readonly setPendingUsername: (username: string) => void;
} {
  const usernameOwner = {};
  const byHttp = new WeakMap<ServerHttp, AuthClientPort>();
  return {
    createAuthClient: (http) => {
      const existing = byHttp.get(http);
      if (existing !== undefined) return existing;
      const client = createInhouseAuthClient({
        baseURL: HARNESS_SERVER_URL,
        clock: args.clock,
        timers: args.timers,
        fetch: http,
        bearerStore: createAppBearerTokenStore(
          createSecureStoreAuthClientStorage(args.secureStorage)
        ),
        openAuthSession: args.openAuthSession,
        callbackUrl: `${HARNESS_SERVER_URL}/sso-callback`,
      });
      sharePendingSignupUsername(client, usernameOwner);
      byHttp.set(http, client);
      return client;
    },
    setPendingUsername: (username) =>
      setPendingSignupUsername(usernameOwner, username),
  };
}

function harnessDeviceModeration(deps: HarnessClientEnvDeps, id: string) {
  return deps.teamRules.forDevice({
    reachable: () => hasReachableServer(deps, id),
    subscribeReachability: deps.net.subscribe,
  });
}

function harnessBasePorts(deps: HarnessClientEnvDeps, id: string) {
  const { session, timers, net } = deps;
  const signals = createPartitionAwareDeviceSignals({
    session,
    net,
    ...(deps.serverIds === undefined ? {} : { serverIds: deps.serverIds }),
    id,
  });
  return {
    ...createInMemoryClientPorts({
      clock: session.ports.clock,
      timers,
      origin: HARNESS_SERVER_URL,
    }),
    frame: harnessFramePort(session.ports.clock, timers),
    network: signals.network,
    lifecycle: signals.lifecycle,
    setForeground: signals.setForeground,
    clock: session.ports.clock,
    timers,
  };
}

async function resetHarnessClientStorage(args: {
  readonly namespace: string;
  readonly kv: ClientEnv['kv'];
  readonly secureStorage: ClientEnv['secureStorage'];
  readonly hardReload: ClientEnv['hardReload'];
  readonly returnTo?: string;
}): Promise<void> {
  clearProductHarnessClientDurable(args.namespace);
  if (args.kv instanceof KvImplInMemory) args.kv.clearForTest();
  await Promise.all([
    args.secureStorage.write(SESSION_TOKEN_KEY, null),
    args.secureStorage.write(DEVICE_ID_KEY, null),
    args.secureStorage.write(LAST_LOCAL_ACCOUNT_ID_KEY, null),
  ]);
  args.hardReload(args.returnTo ?? '/');
}

function createClientBrowserAndAuth(args: {
  readonly id: string;
  readonly browserFetch: HarnessBrowser['fetch'];
  readonly clock: ClientEnv['clock'];
  readonly timers: ClientEnv['timers'];
  readonly secureStorage: ClientEnv['secureStorage'];
}) {
  let setPendingUsername: (username: string) => void = () => undefined;
  const browser = createHarnessBrowser({
    network: args.browserFetch,
    appOrigin: () =>
      'location' in globalThis ? globalThis.location.origin : null,
    onAuthSuccess: () => setPendingUsername(args.id),
  });
  const authFactory = harnessAuthClientFactory({
    clock: args.clock,
    timers: args.timers,
    secureStorage: args.secureStorage,
    openAuthSession: browser.openAuthSession,
  });
  setPendingUsername = authFactory.setPendingUsername;
  return { browser, createAuthClient: authFactory.createAuthClient };
}

export function makeHarnessClientEnv(
  deps: HarnessClientEnvDeps,
  args: {
    readonly id: string;
    readonly clientSql: Map<string, HarnessSql>;
    readonly namespace: string;
  }
): {
  readonly env: ClientEnv;
  readonly browser: HarnessBrowser;
  readonly setForeground: (foreground: boolean) => void;
} {
  const { session, seed, timers } = deps;
  const { id, clientSql, namespace: ns } = args;
  const { server, browserFetch } = clientNetwork(deps, id);
  const secureStorage = clientSecureStorage(ns);
  const kv = clientKv(ns);
  const { browser, createAuthClient } = createClientBrowserAndAuth({
    id,
    browserFetch,
    clock: session.ports.clock,
    timers,
    secureStorage,
  });
  const events = clientEvents(deps, id);
  const { setForeground, ...basePorts } = harnessBasePorts(deps, id);
  const env = assembleClientEnv({
    ...basePorts,
    sessionIdentity: clientSessionIdentity(secureStorage),
    createId: createSeededCreateId(
      createSeededRng(`${seed.toString()}:client:${ns}`).random
    ),
    random: deps.roomNode.clientRandom ?? session.ports.random,
    seed,
    server: server.fetch,
    getEvents: events.current,
    createPubSub: (options) =>
      options.url.length === 0 ? null : events.recreate(),
    openSqlClient: clientSqlOpener(deps, id, clientSql, secureStorage),
    kv,
    secureStorage,
    room: clientRoomTransport(deps, id),
    serverUrl: HARNESS_SERVER_URL,
    createAuthClient,
    resetLocalStorage: (returnTo?: string) =>
      resetHarnessClientStorage({
        namespace: ns,
        kv,
        secureStorage,
        hardReload: env.hardReload,
        ...(returnTo === undefined ? {} : { returnTo }),
      }),
    originAvailability: server.availability,
    isEmailSignIn: () => deps.syntheticUserDevices.has(id),
    openExternalUrl: browser.openExternalUrl,
    resolveDatabaseName: ({ userId }) => `${ns}_${userId}`,
    moderation: harnessDeviceModeration(deps, id),
  });
  return { env, browser, setForeground };
}
