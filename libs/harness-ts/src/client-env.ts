// @io-wall-ok storage dynamic
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { assembleClientEnv } from '@libs/app-root-client-ts/assemble-client-env';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import {
  createAppBearerTokenStore,
  createSecureStoreAuthClientStorage,
} from '@libs/app-root-shared-ts/auth-client-storage';
import { setPendingSignupUsername } from '@libs/auth-shared-ts/pending-signup-username';
import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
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
import type { HarnessAccountReadyDelays } from './account-ready-delay';
import { accountReadyDelayFetch } from './account-ready-delay';
import type { HarnessAppBuilds } from './app-build';
import { appBuildFetch } from './app-build';
import type { HarnessBillingProviders } from './billing';
import type { HarnessBrowser } from './browser';
import { createHarnessBrowser } from './browser';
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

function clientServerFetch(deps: HarnessClientEnvDeps, id: string) {
  return accountReadyDelayFetch({
    delays: deps.accountReadyDelays,
    clientId: id,
    timers: deps.timers,
    inner: appBuildFetch(deps.appBuilds, id, deps.loadBalancer.fetchFrom(id)),
  });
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
        deps.net.isReachable(id, HARNESS_PRIMARY_SERVER_ID) &&
        deps.net.isReachable(`${id}:events`, HARNESS_PRIMARY_SERVER_ID),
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
  const server = harnessClientServerFetch({
    serverUrl: HARNESS_SERVER_URL,
    fetch: clientServerFetch(deps, id),
    clock: deps.session.ports.clock,
    timers: deps.timers,
  });
  const browserFetch = harnessBrowserFetch({
    idps: deps.idps,
    billing: deps.billing,
    net: deps.net,
    from: id,
    server: server.fetch,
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
        deps.net.isReachable(id, HARNESS_PRIMARY_SERVER_ID) &&
        deps.net.isReachable(id, HARNESS_ROOM_HOST_ID),
      subscribeReachability: deps.net.subscribe,
      timers: deps.timers,
    });
}

function createPartitionAwareDeviceSignals(args: {
  readonly session: Session;
  readonly net: HarnessNet;
  readonly id: string;
}) {
  const isOnline = () =>
    args.net.isReachable(args.id, HARNESS_PRIMARY_SERVER_ID);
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
  return { network, lifecycle: lifecycleControl.lifecycle };
}

function harnessAuthClientFactory(args: {
  readonly clock: ClientEnv['clock'];
  readonly timers: ClientEnv['timers'];
  readonly secureStorage: ClientEnv['secureStorage'];
  readonly openAuthSession: HarnessBrowser['openAuthSession'];
}): ClientEnv['createAuthClient'] {
  let cached: ReturnType<typeof createInhouseAuthClient> | undefined;
  return (http) => {
    cached ??= createInhouseAuthClient({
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
    return cached;
  };
}

function harnessDeviceModeration(deps: HarnessClientEnvDeps, id: string) {
  return deps.teamRules.forDevice({
    reachable: () => deps.net.isReachable(id, HARNESS_PRIMARY_SERVER_ID),
    subscribeReachability: deps.net.subscribe,
  });
}

function harnessBasePorts(deps: HarnessClientEnvDeps, id: string) {
  const { session, timers, net } = deps;
  const signals = createPartitionAwareDeviceSignals({ session, net, id });
  return {
    ...createInMemoryClientPorts({
      clock: session.ports.clock,
      timers,
      origin: HARNESS_SERVER_URL,
    }),
    frame: harnessFramePort(session.ports.clock, timers),
    network: signals.network,
    lifecycle: signals.lifecycle,
    clock: session.ports.clock,
    timers,
  };
}

export function makeHarnessClientEnv(
  deps: HarnessClientEnvDeps,
  args: {
    readonly id: string;
    readonly clientSql: Map<string, HarnessSql>;
    readonly namespace: string;
  }
): { readonly env: ClientEnv; readonly browser: HarnessBrowser } {
  const { session, seed, timers } = deps;
  const { id, clientSql, namespace: ns } = args;
  const { server, browserFetch } = clientNetwork(deps, id);
  const browser = createHarnessBrowser({
    network: browserFetch,
    appOrigin: () =>
      'location' in globalThis ? globalThis.location.origin : null,
    onAuthSuccess: () =>
      setPendingSignupUsername(env.createAuthClient(env.server), id),
  });
  const events = clientEvents(deps, id);
  const secureStorage = clientSecureStorage(ns);
  const env = assembleClientEnv({
    ...harnessBasePorts(deps, id),
    createId: createSeededCreateId(
      createSeededRng(`${seed.toString()}:client:${ns}`).random
    ),
    random: deps.roomNode.clientRandom ?? session.ports.random,
    seed,
    server: server.fetch,
    getEvents: events.current,
    createPubSub: events.recreate,
    openSqlClient: clientSqlOpener(deps, id, clientSql, secureStorage),
    kv: clientKv(ns),
    secureStorage,
    room: clientRoomTransport(deps, id),
    serverUrl: HARNESS_SERVER_URL,
    createAuthClient: harnessAuthClientFactory({
      clock: session.ports.clock,
      timers,
      secureStorage,
      openAuthSession: browser.openAuthSession,
    }),
    originAvailability: server.availability,
    isEmailSignIn: () => deps.syntheticUserDevices.has(id),
    openExternalUrl: browser.openExternalUrl,
    resolveDatabaseName: ({ userId }) => `${ns}_${userId}`,
    moderation: harnessDeviceModeration(deps, id),
  });
  return { env, browser };
}
